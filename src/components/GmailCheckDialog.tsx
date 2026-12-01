import { useEffect, useMemo, useState } from 'react';
import { dbApi } from '../db/database';
import { useI18n } from '../i18n/I18nContext';
import type { Deadline, PriorityLevel } from '../types/models';
import {
  buildDeadlineReconcileIndex,
  buildSourceKey,
  canonicalTaskKey,
  classifyIncomingDeadline,
  formatUtcDdMmYyyy,
  formatUtcIsoDate,
  isHighPriority,
  parseUtcDateString,
  resolveEmailDeadlineDate,
} from '../utils/dateAndPriority';
import { analyzeEmailBatch } from '../utils/geminiClient';
import {
  clearGmailMemoryToken,
  fetchRecentGmailCandidates,
  GmailError,
  hasValidGmailMemoryToken,
  requestGmailAccessToken,
  runBatchedGeminiEmailAnalysis,
} from '../utils/gmailClient';
import {
  getGeminiApiKeys,
  markFirstGeminiWarningSeen,
  recordMailCheckError,
  recordMailCheckSuccess,
} from '../utils/settingsStorage';
import { Icon } from './Icons';

interface EditableGmailDeadline {
  id: number;
  included: boolean;
  goal: string;
  whatToSubmit: string;
  isoDate: string;
  dateMillis: number;
  time: string;
  priority: PriorityLevel;
  sourceEmailId: string;
}

type CheckPhase = 'CONFIRM' | 'AUTHORIZING' | 'FETCHING' | 'ANALYZING' | 'REVIEW' | 'ERROR';

interface GmailCheckDialogProps {
  existingDeadlines: Deadline[];
  formatGeminiError: (err: unknown) => string;
  onSaveDeadlines: (items: Array<Omit<Deadline, 'id'>>) => Promise<{
    added: number;
    updated: number;
    skippedDuplicates: number;
  }>;
  onStatusChanged?: () => void;
  onDismiss: () => void;
  onShowMessage: (text: string) => void;
}

export function GmailCheckDialog({
  existingDeadlines,
  formatGeminiError,
  onSaveDeadlines,
  onStatusChanged,
  onDismiss,
  onShowMessage,
}: GmailCheckDialogProps) {
  const { language, t } = useI18n();
  const [phase, setPhase] = useState<CheckPhase>('CONFIRM');
  const [errorText, setErrorText] = useState<string>('');
  const [partialErrorText, setPartialErrorText] = useState<string>('');
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number } | null>(
    null
  );
  const [stats, setStats] = useState({
    newlyInspected: 0,
    skippedProcessed: 0,
    candidatesFound: 0,
  });
  const [reviewItems, setReviewItems] = useState<EditableGmailDeadline[]>([]);
  const [deletedKeys, setDeletedKeys] = useState<Set<string>>(() => new Set());
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    void dbApi.getDeletedDeadlineKeys().then(setDeletedKeys);
  }, []);

  const reconcileIndex = useMemo(
    () => buildDeadlineReconcileIndex(existingDeadlines, deletedKeys),
    [existingDeadlines, deletedKeys]
  );

  const checkItemDuplicate = (item: EditableGmailDeadline): boolean => {
    const datePart = item.dateMillis > 0 ? formatUtcDdMmYyyy(item.dateMillis) : '';
    const fullDate = datePart && item.time.trim() ? `${datePart}, ${item.time.trim()}` : datePart;
    const { action } = classifyIncomingDeadline(
      {
        goal: item.goal,
        whatToSubmit: item.whatToSubmit,
        priority: item.priority,
        date: fullDate,
        dateMillis: item.dateMillis,
      },
      reconcileIndex,
      t('mail_see_email')
    );
    return action !== 'ADD' && action !== 'UPDATE';
  };

  const formatGmailError = (err: unknown): string => {
    if (err instanceof GmailError) {
      switch (err.code) {
        case 'GIS_LOAD_FAILED':
          return t('gmail_error_gis_load');
        case 'AUTH_CANCELLED':
          return t('gmail_error_auth_cancelled');
        case 'AUTH_FAILED':
          return t('gmail_error_auth_failed', err.detail ?? '');
        case 'API_ERROR':
          return t('gmail_error_api', err.httpStatus ?? 0, err.detail ?? '');
        case 'NETWORK':
          return t('gmail_error_network');
      }
    }
    return formatGeminiError(err);
  };

  const runGmailCheck = async (forceAccountSelect = false) => {
    const geminiKeys = getGeminiApiKeys();
    if (!geminiKeys.trim()) {
      setErrorText(t('snackbar_gemini_keys_missing'));
      setPhase('ERROR');
      return;
    }

    markFirstGeminiWarningSeen();
    setErrorText('');
    setPartialErrorText('');
    setBatchProgress(null);
    setPhase('AUTHORIZING');

    try {
      const accessToken = await requestGmailAccessToken(forceAccountSelect);

      setPhase('FETCHING');
      const [processedIds, freshDeletedKeys] = await Promise.all([
        dbApi.getProcessedEmailIds(),
        dbApi.getDeletedDeadlineKeys(),
      ]);
      setDeletedKeys(freshDeletedKeys);
      const freshIndex = buildDeadlineReconcileIndex(existingDeadlines, freshDeletedKeys);
      const fetched = await fetchRecentGmailCandidates(accessToken, processedIds, {
        noSubject: t('mail_no_subject'),
        unknownSender: t('mail_unknown_sender'),
      });

      if (fetched.nonCandidateIds.length > 0) {
        await dbApi.markProcessedEmails(fetched.nonCandidateIds);
      }

      setStats({
        newlyInspected: fetched.newlyInspected,
        skippedProcessed: fetched.skippedAlreadyProcessed,
        candidatesFound: fetched.candidates.length,
      });

      if (fetched.candidates.length === 0) {
        recordMailCheckSuccess();
        onStatusChanged?.();
        setReviewItems([]);
        setPhase('REVIEW');
        return;
      }

      setPhase('ANALYZING');
      const analysis = await runBatchedGeminiEmailAnalysis({
        candidates: fetched.candidates,
        analyzeBatch: (batch) => analyzeEmailBatch(batch, geminiKeys, language),
        onBatchSucceeded: (ids) => dbApi.markProcessedEmails(ids),
        onBatchProgress: (current, total) => setBatchProgress({ current, total }),
      });

      if (analysis.failedError) {
        const partialMsg = t(
          'gmail_partial_batch_error',
          analysis.processedBatches,
          analysis.totalBatches,
          formatGmailError(analysis.failedError)
        );
        setPartialErrorText(partialMsg);
        recordMailCheckError(formatGmailError(analysis.failedError));
        onStatusChanged?.();
      } else {
        recordMailCheckSuccess();
        onStatusChanged?.();
      }

      const seenInBatchCanonical = new Set<string>();
      const mapped: EditableGmailDeadline[] = [];

      analysis.items.forEach(({ parsed, candidate: src }, idx) => {
        const goal = parsed.summary.trim() || src.subject;
        if (!goal) return;

        const deliverable = parsed.deliverable.trim() || t('mail_see_email');
        const resolved = resolveEmailDeadlineDate(parsed.deadlineDate, parsed.deadlineDisplay);
        const taskKey = canonicalTaskKey(goal);

        // Deduplicate within the same Gemini run by canonical task key
        if (taskKey && seenInBatchCanonical.has(taskKey)) return;
        if (taskKey) seenInBatchCanonical.add(taskKey);

        const datePart = resolved.dateMillis > 0 ? formatUtcDdMmYyyy(resolved.dateMillis) : '';
        const fullDate = datePart && resolved.time.trim() ? `${datePart}, ${resolved.time.trim()}` : datePart;
        const { action } = classifyIncomingDeadline(
          {
            goal,
            whatToSubmit: deliverable,
            priority: parsed.priority,
            date: fullDate,
            dateMillis: resolved.dateMillis,
          },
          freshIndex,
          t('mail_see_email')
        );
        const item: EditableGmailDeadline = {
          id: idx + 1,
          included: action === 'ADD' || action === 'UPDATE',
          goal,
          whatToSubmit: deliverable,
          isoDate: resolved.dateMillis > 0 ? formatUtcIsoDate(resolved.dateMillis) : '',
          dateMillis: resolved.dateMillis,
          time: resolved.time,
          priority: parsed.priority,
          sourceEmailId: src.id,
        };
        mapped.push(item);
      });

      setReviewItems(mapped);
      setPhase('REVIEW');
    } catch (err) {
      const formatted = formatGmailError(err);
      if (!(err instanceof GmailError && err.code === 'AUTH_CANCELLED')) {
        recordMailCheckError(formatted);
        onStatusChanged?.();
      }
      setErrorText(formatted);
      setPhase('ERROR');
    }
  };

  const selectedCount = reviewItems.filter((i) => i.included && i.goal.trim()).length;
  const isBusy = phase === 'AUTHORIZING' || phase === 'FETCHING' || phase === 'ANALYZING' || isSaving;

  const handleSave = async () => {
    if (selectedCount === 0 || isSaving) return;
    setIsSaving(true);
    try {
      const toInsert: Array<Omit<Deadline, 'id'>> = reviewItems
        .filter((item) => item.included && item.goal.trim().length > 0)
        .map((item) => {
          const datePart = item.dateMillis > 0 ? formatUtcDdMmYyyy(item.dateMillis) : '';
          const formattedDate =
            datePart && item.time.trim() ? `${datePart}, ${item.time.trim()}` : datePart;
          const cleanGoal = item.goal.trim();
          return {
            goal: cleanGoal,
            whatToSubmit: item.whatToSubmit.trim() || t('mail_see_email'),
            priority: item.priority,
            date: formattedDate,
            dateMillis: item.dateMillis,
            link: '',
            isCompleted: false,
            completedAt: 0,
            sourceKey: buildSourceKey(cleanGoal, formattedDate),
            sourceEmailId: item.sourceEmailId,
            sourceType: 'EMAIL',
            isUserEdited: false,
          };
        });

      const summary = await onSaveDeadlines(toInsert);
      onDismiss();
      const totalSaved = summary.added + summary.updated;
      if (summary.skippedDuplicates > 0) {
        onShowMessage(
          t('snackbar_email_deadlines_saved_with_dups', totalSaved, summary.skippedDuplicates)
        );
      } else {
        onShowMessage(t('snackbar_email_deadlines_saved', totalSaved));
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      onClick={() => {
        if (!isBusy) onDismiss();
      }}
    >
      <div
        className="modal-card modal-card--wide"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 className="modal-title">
            <Icon name="mail" size={20} style={{ color: 'var(--accent)' }} />
            {phase === 'REVIEW'
              ? t('gmail_review_title', reviewItems.length)
              : t('gmail_check_title')}
          </h2>
          <button
            type="button"
            className="icon-btn icon-btn--sm"
            disabled={isBusy}
            aria-label={t('btn_close')}
            onClick={onDismiss}
          >
            <Icon name="close" size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ gap: 12 }}>
          {phase === 'CONFIRM' && (
            <>
              <div className="status-banner status-banner--amber col" style={{ gap: 6, fontWeight: 550 }}>
                <span>{t('gmail_test_access_hint')}</span>
                <a
                  href="mailto:elchinbrave83010@gmail.com?subject=DueDay%20Gmail%20Test%20Access"
                  style={{ color: 'inherit', textDecoration: 'underline', fontWeight: 700, alignSelf: 'flex-start' }}
                >
                  elchinbrave83010@gmail.com
                </a>
              </div>
              <p className="text-sm" style={{ margin: 0, whiteSpace: 'pre-line' }}>
                {t('gmail_privacy_warning_body')}
              </p>
              {hasValidGmailMemoryToken() && (
                <div className="row-between">
                  <span className="text-xs text-muted">{t('gmail_session_active_hint')}</span>
                  <button
                    type="button"
                    className="btn btn--text btn--sm"
                    onClick={() => {
                      clearGmailMemoryToken();
                      void runGmailCheck(true);
                    }}
                  >
                    {t('gmail_switch_account')}
                  </button>
                </div>
              )}
            </>
          )}

          {(phase === 'AUTHORIZING' || phase === 'FETCHING' || phase === 'ANALYZING') && (
            <div className="empty-state" style={{ minHeight: 160 }}>
              <span
                className="spinner"
                style={{ width: 28, height: 28, borderWidth: 3, color: 'var(--accent)' }}
              />
              <span className="text-sm" style={{ fontWeight: 600 }}>
                {phase === 'AUTHORIZING'
                  ? t('gmail_status_authorizing')
                  : phase === 'FETCHING'
                    ? t('gmail_status_fetching')
                    : batchProgress && batchProgress.total > 1
                      ? `${t('gmail_status_analyzing')} (${batchProgress.current}/${batchProgress.total})`
                      : t('gmail_status_analyzing')}
              </span>
            </div>
          )}

          {phase === 'ERROR' && (
            <div className="col" style={{ gap: 10 }}>
              <div className="status-banner status-banner--error">{errorText}</div>
              <div className="status-banner status-banner--amber col" style={{ gap: 6, fontWeight: 550 }}>
                <span>{t('gmail_test_access_hint')}</span>
                <a
                  href="mailto:elchinbrave83010@gmail.com?subject=DueDay%20Gmail%20Test%20Access"
                  style={{ color: 'inherit', textDecoration: 'underline', fontWeight: 700, alignSelf: 'flex-start' }}
                >
                  elchinbrave83010@gmail.com
                </a>
              </div>
            </div>
          )}

          {phase === 'REVIEW' && (
            <>
              <div className="status-banner status-banner--neutral" style={{ fontWeight: 500 }}>
                {t(
                  'gmail_review_summary',
                  stats.newlyInspected,
                  stats.skippedProcessed,
                  stats.candidatesFound,
                  reviewItems.length
                )}
              </div>
              {partialErrorText && (
                <div className="status-banner status-banner--amber" style={{ fontWeight: 550 }}>
                  {partialErrorText}
                </div>
              )}
              <p className="text-xs text-muted" style={{ margin: 0 }}>
                {t('gmail_readonly_note')}
              </p>

              {reviewItems.length === 0 ? (
                <div className="empty-state" style={{ minHeight: 130 }}>
                  <Icon name="check" size={38} style={{ color: 'var(--success)' }} />
                  <span>{t('gmail_review_empty')}</span>
                </div>
              ) : (
                <>
                  <p className="text-xs text-muted" style={{ margin: 0 }}>
                    {t('email_review_desc')}
                  </p>
                  <div className="col" style={{ gap: 10 }}>
                    {reviewItems.map((item) => {
                      const isDup = checkItemDuplicate(item);
                      const isHigh = isHighPriority(item.priority);

                      return (
                        <div key={item.id} className="syllabus-subitem">
                          <div className="row-between">
                            <div className="row" style={{ gap: 8 }}>
                              <input
                                type="checkbox"
                                className="checkbox"
                                checked={item.included}
                                onChange={(e) =>
                                  setReviewItems((prev) =>
                                    prev.map((x) =>
                                      x.id === item.id
                                        ? { ...x, included: e.target.checked }
                                        : x
                                    )
                                  )
                                }
                              />
                              {isDup && (
                                <span className="badge badge--secondary">
                                  {t('syllabus_deadline_duplicate_badge')}
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              className="icon-btn icon-btn--sm"
                              aria-label={t('cd_delete')}
                              onClick={() =>
                                setReviewItems((prev) => prev.filter((x) => x.id !== item.id))
                              }
                            >
                              <Icon name="delete" size={16} />
                            </button>
                          </div>

                          <input
                            type="text"
                            className="input"
                            value={item.goal}
                            placeholder={t('label_goal_required').replace(' *', '')}
                            onChange={(e) =>
                              setReviewItems((prev) =>
                                prev.map((x) =>
                                  x.id === item.id ? { ...x, goal: e.target.value } : x
                                )
                              )
                            }
                          />

                          <input
                            type="text"
                            className="input"
                            value={item.whatToSubmit}
                            placeholder={t('label_what_to_submit_required').replace(' *', '')}
                            onChange={(e) =>
                              setReviewItems((prev) =>
                                prev.map((x) =>
                                  x.id === item.id ? { ...x, whatToSubmit: e.target.value } : x
                                )
                              )
                            }
                          />

                          <div className="row" style={{ flexWrap: 'wrap' }}>
                            <input
                              type="date"
                              className="input"
                              style={{ flex: 1.2, minWidth: 130 }}
                              value={item.isoDate}
                              onChange={(e) => {
                                const iso = e.target.value;
                                const ms = iso ? parseUtcDateString(iso) : 0;
                                setReviewItems((prev) =>
                                  prev.map((x) =>
                                    x.id === item.id
                                      ? { ...x, isoDate: iso, dateMillis: ms }
                                      : x
                                  )
                                );
                              }}
                            />
                            <input
                              type="time"
                              className="input"
                              style={{ flex: 0.85, minWidth: 96 }}
                              value={item.time}
                              onChange={(e) =>
                                setReviewItems((prev) =>
                                  prev.map((x) =>
                                    x.id === item.id ? { ...x, time: e.target.value } : x
                                  )
                                )
                              }
                            />
                            <button
                              type="button"
                              className={`chip ${isHigh ? 'selected-danger' : 'selected'}`}
                              onClick={() =>
                                setReviewItems((prev) =>
                                  prev.map((x) =>
                                    x.id === item.id
                                      ? { ...x, priority: isHigh ? 'MEDIUM' : 'HIGH' }
                                      : x
                                  )
                                )
                              }
                            >
                              {t(isHigh ? 'priority_high' : 'priority_medium')}
                            </button>
                          </div>

                          {item.dateMillis <= 0 && (
                            <span className="text-xs text-muted">
                              {t('date_unannounced')} — {t('email_review_no_date_hint')}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </>
          )}
        </div>

        <div className="modal-footer">
          {phase === 'CONFIRM' && (
            <>
              <button type="button" className="btn btn--text" onClick={onDismiss}>
                {t('btn_cancel')}
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => void runGmailCheck(false)}
              >
                {t('btn_check_gmail')}
              </button>
            </>
          )}

          {phase === 'ERROR' && (
            <>
              <button type="button" className="btn btn--text" onClick={onDismiss}>
                {t('btn_close')}
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => void runGmailCheck(false)}
              >
                {t('btn_retry')}
              </button>
            </>
          )}

          {phase === 'REVIEW' && (
            <>
              <button
                type="button"
                className="btn btn--outlined"
                disabled={isSaving}
                onClick={onDismiss}
              >
                {t('btn_close')}
              </button>
              {reviewItems.length > 0 && (
                <button
                  type="button"
                  className="btn btn--primary"
                  disabled={selectedCount === 0 || isSaving}
                  onClick={() => void handleSave()}
                >
                  {isSaving ? (
                    <span className="spinner" />
                  ) : (
                    t('btn_save_email_deadlines', selectedCount)
                  )}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
