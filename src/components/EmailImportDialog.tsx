import { useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18nContext';
import type { Deadline, PriorityLevel } from '../types/models';
import {
  buildSourceKey,
  formatUtcDdMmYyyy,
  formatUtcIsoDate,
  isHighPriority,
  parseUtcDateString,
  resolveEmailDeadlineDate,
} from '../utils/dateAndPriority';
import {
  cleanPastedEmailBody,
  parseEmlFileText,
  type ParsedEmlContent,
} from '../utils/emlParser';
import {
  analyzeEmailImageFile,
  analyzeEmailText,
  MAX_GEMINI_FILE_BYTES,
} from '../utils/geminiClient';
import { getGeminiApiKeys, markFirstGeminiWarningSeen } from '../utils/settingsStorage';
import { normalizeSubjectName } from '../utils/studyCalculations';
import { ConfirmDialog } from './ConfirmDialog';
import { Icon } from './Icons';

interface EditableEmailDeadline {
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

interface EmailImportDialogProps {
  existingDeadlines: Deadline[];
  formatGeminiError: (err: unknown) => string;
  onSaveDeadlines: (items: Array<Omit<Deadline, 'id'>>) => Promise<{
    added: number;
    skippedDuplicates: number;
  }>;
  onDismiss: () => void;
  onOpenSettings: () => void;
  onShowMessage: (text: string) => void;
}

export function EmailImportDialog({
  existingDeadlines,
  formatGeminiError,
  onSaveDeadlines,
  onDismiss,
  onOpenSettings,
  onShowMessage,
}: EmailImportDialogProps) {
  const { t } = useI18n();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [inputMode, setInputMode] = useState<'TEXT' | 'FILE'>('TEXT');
  const [subject, setSubject] = useState('');
  const [bodyText, setBodyText] = useState('');

  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [parsedEml, setParsedEml] = useState<ParsedEmlContent | null>(null);
  const [selectedFileName, setSelectedFileName] = useState('');

  const [showPrivacyConfirm, setShowPrivacyConfirm] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [reviewItems, setReviewItems] = useState<EditableEmailDeadline[] | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const existingKeys = useMemo(() => {
    const sourceKeys = new Set<string>();
    const emailIds = new Set<string>();
    const goalMillisPairs = new Set<string>();
    for (const d of existingDeadlines) {
      sourceKeys.add(buildSourceKey(d.goal, d.date));
      if (d.sourceKey.trim()) sourceKeys.add(d.sourceKey.trim());
      if (d.sourceEmailId.trim()) emailIds.add(d.sourceEmailId.trim());
      if (d.dateMillis > 0) {
        goalMillisPairs.add(`${normalizeSubjectName(d.goal)}|${d.dateMillis}`);
      }
    }
    return { sourceKeys, emailIds, goalMillisPairs };
  }, [existingDeadlines]);

  const checkItemDuplicate = (item: EditableEmailDeadline): boolean => {
    if (item.sourceEmailId.trim() && existingKeys.emailIds.has(item.sourceEmailId.trim())) {
      return true;
    }
    const datePart = item.dateMillis > 0 ? formatUtcDdMmYyyy(item.dateMillis) : '';
    const fullDate = datePart && item.time.trim() ? `${datePart}, ${item.time.trim()}` : datePart;
    const key = buildSourceKey(item.goal, fullDate);
    if (existingKeys.sourceKeys.has(key)) return true;
    if (item.dateMillis > 0) {
      const pair = `${normalizeSubjectName(item.goal)}|${item.dateMillis}`;
      if (existingKeys.goalMillisPairs.has(pair)) return true;
    }
    return false;
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAnalyzeError(null);

    if (file.size === 0) {
      setAnalyzeError(t('snackbar_file_read_failed'));
      return;
    }
    if (file.size > MAX_GEMINI_FILE_BYTES) {
      setAnalyzeError(t('syllabus_error_file_too_large'));
      return;
    }

    const lowerName = file.name.toLowerCase();
    const isEml = lowerName.endsWith('.eml') || file.type === 'message/rfc822';
    const isImage = file.type.startsWith('image/');

    if (isEml) {
      try {
        const raw = await file.text();
        const parsed = parseEmlFileText(raw);
        if (!parsed.body && !parsed.subject) {
          setAnalyzeError(t('snackbar_file_read_failed'));
          return;
        }
        setSelectedImage(null);
        setParsedEml(parsed);
        setSelectedFileName(file.name);
      } catch {
        setAnalyzeError(t('snackbar_file_read_failed'));
      }
    } else if (isImage) {
      setParsedEml(null);
      setSelectedImage(file);
      setSelectedFileName(file.name);
    } else {
      setAnalyzeError(t('snackbar_email_file_unsupported'));
    }
  };

  const hasValidInput =
    inputMode === 'TEXT'
      ? bodyText.trim().length > 0 || subject.trim().length > 0
      : selectedImage !== null || parsedEml !== null;

  const handleRequestAnalyze = () => {
    setAnalyzeError(null);
    if (!getGeminiApiKeys().trim()) {
      onShowMessage(t('snackbar_gemini_keys_missing'));
      onDismiss();
      onOpenSettings();
      return;
    }
    if (!hasValidInput) {
      setAnalyzeError(t('snackbar_email_empty_input'));
      return;
    }
    setShowPrivacyConfirm(true);
  };

  const handleConfirmAnalyze = async () => {
    setShowPrivacyConfirm(false);
    markFirstGeminiWarningSeen();
    const keys = getGeminiApiKeys();
    if (!keys.trim()) {
      onShowMessage(t('snackbar_gemini_keys_missing'));
      return;
    }

    setIsAnalyzing(true);
    setAnalyzeError(null);

    try {
      let parsedList;
      let fallbackSubject = subject.trim();
      let sourceEmailId = '';

      if (inputMode === 'FILE' && selectedImage) {
        parsedList = await analyzeEmailImageFile(selectedImage, keys);
      } else if (inputMode === 'FILE' && parsedEml) {
        fallbackSubject = parsedEml.subject;
        sourceEmailId = parsedEml.messageId;
        parsedList = await analyzeEmailText(
          {
            subject: parsedEml.subject,
            sender: parsedEml.sender,
            body: parsedEml.body,
          },
          keys
        );
      } else {
        const cleanedBody = cleanPastedEmailBody(bodyText);
        parsedList = await analyzeEmailText(
          {
            subject: subject.trim(),
            body: cleanedBody,
          },
          keys
        );
      }

      const mapped: EditableEmailDeadline[] = parsedList
        .map((item, idx) => {
          const goal = item.summary.trim() || fallbackSubject;
          if (!goal) return null;
          const deliverable = item.deliverable.trim() || t('mail_see_email');
          const resolved = resolveEmailDeadlineDate(item.deadlineDate, item.deadlineDisplay);
          const candidate: EditableEmailDeadline = {
            id: idx + 1,
            included: true,
            goal,
            whatToSubmit: deliverable,
            isoDate: resolved.dateMillis > 0 ? formatUtcIsoDate(resolved.dateMillis) : '',
            dateMillis: resolved.dateMillis,
            time: resolved.time,
            priority: item.priority,
            sourceEmailId,
          };
          candidate.included = !checkItemDuplicate(candidate);
          return candidate;
        })
        .filter((x): x is EditableEmailDeadline => x !== null);

      setReviewItems(mapped);
    } catch (err) {
      setAnalyzeError(formatGeminiError(err));
    } finally {
      setIsAnalyzing(false);
    }
  };

  const selectedCount = reviewItems ? reviewItems.filter((i) => i.included && i.goal.trim()).length : 0;

  const handleSave = async () => {
    if (!reviewItems || selectedCount === 0 || isSaving) return;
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
      if (summary.skippedDuplicates > 0) {
        onShowMessage(
          t(
            'snackbar_email_deadlines_saved_with_dups',
            summary.added,
            summary.skippedDuplicates
          )
        );
      } else {
        onShowMessage(t('snackbar_email_deadlines_saved', summary.added));
      }
    } finally {
      setIsSaving(false);
    }
  };

  const transferSummary =
    inputMode === 'FILE' && selectedFileName
      ? `• ${selectedFileName}`
      : `• ${subject.trim() || t('email_input_tab_text')}`;

  return (
    <>
      <div
        className="modal-backdrop"
        role="dialog"
        aria-modal="true"
        onClick={() => {
          if (!isAnalyzing && !isSaving) onDismiss();
        }}
      >
        <div
          className="modal-card modal-card--wide"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="modal-header">
            <h2 className="modal-title">
              <Icon name="mail" size={20} style={{ color: 'var(--accent)' }} />
              {reviewItems === null
                ? t('email_import_title')
                : t('email_review_title', reviewItems.length)}
            </h2>
            <button
              type="button"
              className="icon-btn icon-btn--sm"
              disabled={isAnalyzing || isSaving}
              aria-label={t('btn_close')}
              onClick={onDismiss}
            >
              <Icon name="close" size={18} />
            </button>
          </div>

          <div className="modal-body" style={{ gap: 12 }}>
            {reviewItems === null ? (
              <>
                <p className="text-xs text-muted" style={{ margin: 0 }}>
                  {t('email_import_desc')}
                </p>

                <div className="chip-row">
                  <button
                    type="button"
                    className={`chip ${inputMode === 'TEXT' ? 'selected' : ''}`}
                    disabled={isAnalyzing}
                    onClick={() => {
                      setInputMode('TEXT');
                      setAnalyzeError(null);
                    }}
                  >
                    {t('email_input_tab_text')}
                  </button>
                  <button
                    type="button"
                    className={`chip ${inputMode === 'FILE' ? 'selected' : ''}`}
                    disabled={isAnalyzing}
                    onClick={() => {
                      setInputMode('FILE');
                      setAnalyzeError(null);
                    }}
                  >
                    {t('email_input_tab_file')}
                  </button>
                </div>

                {inputMode === 'TEXT' ? (
                  <div className="col" style={{ gap: 10 }}>
                    <label className="field">
                      <span className="field-label">{t('label_email_subject_optional')}</span>
                      <input
                        type="text"
                        className="input"
                        value={subject}
                        disabled={isAnalyzing}
                        onChange={(e) => setSubject(e.target.value)}
                        placeholder={t('placeholder_email_subject')}
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">{t('label_email_body')}</span>
                      <textarea
                        className="textarea"
                        rows={6}
                        value={bodyText}
                        disabled={isAnalyzing}
                        onChange={(e) => setBodyText(e.target.value)}
                        placeholder={t('placeholder_email_body')}
                      />
                    </label>
                  </div>
                ) : (
                  <div className="col" style={{ gap: 10 }}>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*,.eml,message/rfc822"
                      style={{ display: 'none' }}
                      onChange={(e) => void handleFileChange(e)}
                    />
                    <button
                      type="button"
                      className="btn btn--tonal btn--full"
                      disabled={isAnalyzing}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Icon name="upload_file" size={18} />
                      <span>{t('btn_pick_email_file')}</span>
                    </button>
                    <span className="text-xs text-muted">{t('email_file_hint')}</span>

                    {selectedFileName && (
                      <div className="syllabus-subitem">
                        <div className="row-between">
                          <strong className="text-sm" style={{ wordBreak: 'break-all' }}>
                            {selectedFileName}
                          </strong>
                          <button
                            type="button"
                            className="icon-btn icon-btn--sm"
                            aria-label={t('cd_delete')}
                            onClick={() => {
                              setSelectedImage(null);
                              setParsedEml(null);
                              setSelectedFileName('');
                            }}
                          >
                            <Icon name="close" size={16} />
                          </button>
                        </div>
                        {parsedEml && (
                          <span className="text-xs text-muted">
                            {t(
                              'email_eml_parsed_preview',
                              parsedEml.subject || t('not_specified')
                            )}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {analyzeError && (
                  <div className="status-banner status-banner--error">{analyzeError}</div>
                )}
              </>
            ) : reviewItems.length === 0 ? (
              <div className="empty-state" style={{ minHeight: 150 }}>
                <Icon name="mail" size={40} style={{ color: 'var(--outline)' }} />
                <span>{t('email_review_empty')}</span>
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
                                  prev
                                    ? prev.map((x) =>
                                        x.id === item.id
                                          ? { ...x, included: e.target.checked }
                                          : x
                                      )
                                    : prev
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
                              setReviewItems((prev) =>
                                prev ? prev.filter((x) => x.id !== item.id) : prev
                              )
                            }
                          >
                            <Icon name="block" size={16} />
                          </button>
                        </div>

                        <input
                          type="text"
                          className="input"
                          value={item.goal}
                          placeholder={t('label_goal_required').replace(' *', '')}
                          onChange={(e) =>
                            setReviewItems((prev) =>
                              prev
                                ? prev.map((x) =>
                                    x.id === item.id ? { ...x, goal: e.target.value } : x
                                  )
                                : prev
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
                              prev
                                ? prev.map((x) =>
                                    x.id === item.id
                                      ? { ...x, whatToSubmit: e.target.value }
                                      : x
                                  )
                                : prev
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
                                prev
                                  ? prev.map((x) =>
                                      x.id === item.id
                                        ? { ...x, isoDate: iso, dateMillis: ms }
                                        : x
                                    )
                                  : prev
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
                                prev
                                  ? prev.map((x) =>
                                      x.id === item.id ? { ...x, time: e.target.value } : x
                                    )
                                  : prev
                              )
                            }
                          />
                          <button
                            type="button"
                            className={`chip ${isHigh ? 'selected-danger' : 'selected'}`}
                            onClick={() =>
                              setReviewItems((prev) =>
                                prev
                                  ? prev.map((x) =>
                                      x.id === item.id
                                        ? { ...x, priority: isHigh ? 'MEDIUM' : 'HIGH' }
                                        : x
                                    )
                                  : prev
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
          </div>

          <div className="modal-footer">
            {reviewItems === null ? (
              <>
                <button
                  type="button"
                  className="btn btn--text"
                  disabled={isAnalyzing}
                  onClick={onDismiss}
                >
                  {t('btn_cancel')}
                </button>
                <button
                  type="button"
                  className="btn btn--primary"
                  disabled={!hasValidInput || isAnalyzing}
                  onClick={handleRequestAnalyze}
                >
                  {isAnalyzing ? (
                    <>
                      <span className="spinner" />
                      <span>{t('status_analyzing_email')}</span>
                    </>
                  ) : (
                    <span>{t('btn_analyze_email')}</span>
                  )}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn--outlined"
                  disabled={isSaving}
                  onClick={() => setReviewItems(null)}
                >
                  {t('btn_back_to_input')}
                </button>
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
              </>
            )}
          </div>
        </div>
      </div>

      {showPrivacyConfirm && (
        <ConfirmDialog
          title={t('gemini_privacy_warning_title')}
          message={`${t('gemini_privacy_warning_body')}\n\n${transferSummary}`}
          confirmLabel={t('btn_send_to_gemini')}
          danger={false}
          onCancel={() => setShowPrivacyConfirm(false)}
          onConfirm={() => void handleConfirmAnalyze()}
        />
      )}
    </>
  );
}
