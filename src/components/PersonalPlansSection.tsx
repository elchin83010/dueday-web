import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18nContext';
import { useTheme } from '../theme/ThemeContext';
import {
  ALL_PLAN_CATEGORIES,
  normalizePlanCategory,
  normalizePlanUrgency,
  type PersonalPlan,
  type PlanCategory,
} from '../types/models';
import {
  appendRecognizedSpeech,
  BRAIN_DUMP_MAX_LENGTH,
  categoryColorStyle,
  categoryLabelKey,
  groupAndSortPlans,
  toDraftItems,
  toPersonalPlans,
  type BrainDumpDraftItem,
} from '../utils/brainDump';
import { GeminiError, organizeBrainDumpWithAi } from '../utils/geminiClient';
import {
  getGeminiApiKeys,
  hasSeenFirstGeminiWarning,
  markFirstGeminiWarningSeen,
} from '../utils/settingsStorage';
import { ConfirmDialog } from './ConfirmDialog';
import { ExpandCollapseButton, useCardOverflow } from './ExpandableText';
import { Icon } from './Icons';

const DRAFT_STORAGE_KEY = 'dueday_brain_dump_draft';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0?: SpeechRecognitionAlternativeLike;
  isFinal?: boolean;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
  resultIndex?: number;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function readStoredDraft(): string {
  try {
    return sessionStorage.getItem(DRAFT_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function writeStoredDraft(text: string): void {
  try {
    if (text) {
      sessionStorage.setItem(DRAFT_STORAGE_KEY, text);
    } else {
      sessionStorage.removeItem(DRAFT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

interface PersonalPlansSectionProps {
  personalPlans: PersonalPlan[];
  onAddPlanWithCategory: (category: PlanCategory) => void;
  onEditPlan: (plan: PersonalPlan) => void;
  onUpdatePlan: (plan: PersonalPlan) => Promise<void>;
  onDeletePlan: (plan: PersonalPlan) => void;
  onAddPlansBatch: (items: Array<Omit<PersonalPlan, 'id'>>) => Promise<void>;
  onShowSnackbar: (text: string, actionLabel?: string, onAction?: () => void) => void;
  onOpenSettings: () => void;
}

export function PersonalPlansSection({
  personalPlans,
  onAddPlanWithCategory,
  onEditPlan,
  onUpdatePlan,
  onDeletePlan,
  onAddPlansBatch,
  onShowSnackbar,
  onOpenSettings,
}: PersonalPlansSectionProps) {
  const { language, t } = useI18n();
  const { resolvedTheme } = useTheme();
  const darkTheme = resolvedTheme === 'dark';

  const [brainDumpText, setBrainDumpText] = useState<string>(() => readStoredDraft());
  const [isOrganizing, setIsOrganizing] = useState(false);
  const [brainDumpError, setBrainDumpError] = useState<string | null>(null);
  const [previewDrafts, setPreviewDrafts] = useState<BrainDumpDraftItem[] | null>(null);
  const [showPrivacyConfirm, setShowPrivacyConfirm] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [expandedCards, setExpandedCards] = useState<Record<string, string>>({});

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const speechSupported = useMemo(() => getSpeechRecognitionCtor() !== null, []);

  const categoryGroups = useMemo(() => groupAndSortPlans(personalPlans), [personalPlans]);

  useEffect(() => {
    writeStoredDraft(brainDumpText);
  }, [brainDumpText]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  const toggleVoiceInput = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      onShowSnackbar(t('brain_dump_speech_unavailable'));
      return;
    }

    if (isListening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
      setIsListening(false);
      return;
    }

    try {
      const recognition = new Ctor();
      recognition.lang = language === 'ru' ? 'ru-RU' : language === 'tr' ? 'tr-TR' : 'en-US';
      recognition.interimResults = false;
      recognition.continuous = false;
      recognition.onresult = (event) => {
        const startIdx = event.resultIndex ?? 0;
        let combined = '';
        for (let i = startIdx; i < event.results.length; i++) {
          const piece = event.results[i]?.[0]?.transcript ?? '';
          if (piece) combined += (combined ? ' ' : '') + piece;
        }
        if (combined.trim()) {
          setBrainDumpText((prev) => appendRecognizedSpeech(prev, combined));
          setBrainDumpError(null);
        }
      };
      recognition.onerror = () => {
        setIsListening(false);
      };
      recognition.onend = () => {
        setIsListening(false);
        recognitionRef.current = null;
      };
      recognitionRef.current = recognition;
      setIsListening(true);
      recognition.start();
    } catch {
      setIsListening(false);
      onShowSnackbar(t('brain_dump_speech_unavailable'));
    }
  };

  const executeBrainDumpOrganize = async () => {
    const textToParse = brainDumpText.trim();
    if (!textToParse || isOrganizing) return;

    if (textToParse.length > BRAIN_DUMP_MAX_LENGTH) {
      setBrainDumpError(t('error_brain_dump_too_long', BRAIN_DUMP_MAX_LENGTH));
      return;
    }

    const keys = getGeminiApiKeys();
    if (!keys.trim()) {
      setBrainDumpError(t('snackbar_gemini_keys_missing'));
      onShowSnackbar(t('snackbar_gemini_keys_missing'), t('action_settings'), onOpenSettings);
      return;
    }

    setBrainDumpError(null);
    setIsOrganizing(true);
    try {
      const items = await organizeBrainDumpWithAi(textToParse, keys);
      const drafts = toDraftItems(items);
      if (drafts.length === 0) {
        onShowSnackbar(t('brain_dump_empty_result'));
      } else {
        setPreviewDrafts(drafts);
      }
    } catch (err) {
      if (err instanceof GeminiError) {
        switch (err.code) {
          case 'NO_KEYS':
            setBrainDumpError(t('error_gemini_no_keys'));
            break;
          case 'TOO_LONG':
            setBrainDumpError(t('error_brain_dump_too_long', BRAIN_DUMP_MAX_LENGTH));
            break;
          case 'QUOTA_EXHAUSTED':
            setBrainDumpError(t('error_gemini_quota_exhausted', err.keyCount ?? 1));
            break;
          case 'API_ERROR':
            setBrainDumpError(t('error_gemini_api', err.httpStatus ?? 0, err.detail ?? ''));
            break;
          case 'INVALID_JSON':
            setBrainDumpError(t('error_gemini_invalid_brain_dump_json', err.detail ?? ''));
            break;
          case 'MAX_ATTEMPTS':
            setBrainDumpError(t('error_gemini_brain_dump_max_attempts'));
            break;
          case 'NETWORK':
            setBrainDumpError(err.detail || t('mail_unknown_gemini_error'));
            break;
        }
      } else {
        setBrainDumpError(err instanceof Error ? err.message : t('mail_unknown_gemini_error'));
      }
    } finally {
      setIsOrganizing(false);
    }
  };

  const handleOrganizeClick = () => {
    const textToParse = brainDumpText.trim();
    if (!textToParse || isOrganizing) return;

    if (textToParse.length > BRAIN_DUMP_MAX_LENGTH) {
      setBrainDumpError(t('error_brain_dump_too_long', BRAIN_DUMP_MAX_LENGTH));
      return;
    }

    const keys = getGeminiApiKeys();
    if (!keys.trim()) {
      setBrainDumpError(t('snackbar_gemini_keys_missing'));
      onShowSnackbar(t('snackbar_gemini_keys_missing'), t('action_settings'), onOpenSettings);
      return;
    }

    if (!hasSeenFirstGeminiWarning()) {
      setShowPrivacyConfirm(true);
      return;
    }

    void executeBrainDumpOrganize();
  };

  const handleToggleDoneWithUndo = async (plan: PersonalPlan, checked: boolean) => {
    await onUpdatePlan({ ...plan, isDone: checked });
    onShowSnackbar(
      t(checked ? 'snackbar_plan_done' : 'snackbar_plan_undone', plan.title),
      t('action_undo'),
      () => {
        void onUpdatePlan({ ...plan, isDone: !checked });
      }
    );
  };

  const isOverLimit = brainDumpText.length > BRAIN_DUMP_MAX_LENGTH;
  const isAtLimit = brainDumpText.length >= BRAIN_DUMP_MAX_LENGTH;

  return (
    <div className="page-container" style={{ gap: 12 }}>
      {/* AI Brain Dump Card */}
      <section className="card col" style={{ gap: 10, padding: 14 }}>
        <div className="row-between" style={{ gap: 8 }}>
          <h2 className="section-heading" style={{ margin: 0, fontSize: 16 }}>
            {t('brain_dump_title')}
          </h2>
          <button
            type="button"
            className="btn btn--outlined btn--sm"
            style={{ minHeight: 40 }}
            onClick={() => onAddPlanWithCategory('OTHER')}
          >
            <Icon name="add" size={18} />
            <span>{t('btn_add_manual')}</span>
          </button>
        </div>

        <div className="col" style={{ gap: 4 }}>
          <textarea
            className={`textarea ${isOverLimit ? 'error' : ''}`}
            value={brainDumpText}
            onChange={(e) => {
              setBrainDumpText(e.target.value.slice(0, BRAIN_DUMP_MAX_LENGTH));
              if (brainDumpError) setBrainDumpError(null);
            }}
            placeholder={t('brain_dump_placeholder')}
            rows={3}
            maxLength={BRAIN_DUMP_MAX_LENGTH}
          />
          <div className="row-between" style={{ gap: 8 }}>
            <span className="text-xs text-muted">
              {isListening ? t('brain_dump_speech_listening') : t('brain_dump_privacy_notice')}
            </span>
            <span
              className="text-xs"
              style={{
                flexShrink: 0,
                fontVariantNumeric: 'tabular-nums',
                color: isAtLimit ? 'var(--error)' : 'var(--on-surface-variant)',
                fontWeight: isAtLimit ? 650 : 400,
              }}
            >
              {t('brain_dump_char_count', brainDumpText.length, BRAIN_DUMP_MAX_LENGTH)}
            </span>
          </div>
        </div>

        <div className="row" style={{ gap: 10 }}>
          {speechSupported && (
            <button
              type="button"
              className={`btn ${isListening ? 'btn--danger' : 'btn--tonal'}`}
              style={{ width: 48, minHeight: 48, padding: 0, flexShrink: 0 }}
              disabled={isOrganizing}
              aria-label={t('cd_voice_input')}
              aria-pressed={isListening}
              onClick={toggleVoiceInput}
            >
              <Icon name="mic" size={22} />
            </button>
          )}

          <button
            type="button"
            className="btn btn--primary"
            style={{ flex: 1, minHeight: 48 }}
            disabled={!brainDumpText.trim() || isOverLimit || isOrganizing}
            onClick={handleOrganizeClick}
          >
            {isOrganizing ? (
              <>
                <span className="spinner" />
                <span>{t('btn_brain_dump_organizing')}</span>
              </>
            ) : (
              <>
                <Icon name="dataset" size={18} />
                <span>{t('btn_brain_dump_organize')}</span>
              </>
            )}
          </button>
        </div>

        {brainDumpError && (
          <div className="brain-dump-error-banner" role="alert">
            <span className="text-xs" style={{ flex: 1 }}>
              {brainDumpError}
            </span>
            <button
              type="button"
              className="btn btn--tonal btn--sm"
              style={{ flexShrink: 0 }}
              disabled={isOrganizing || !brainDumpText.trim() || isOverLimit}
              onClick={handleOrganizeClick}
            >
              {t('btn_retry')}
            </button>
          </div>
        )}
      </section>

      <h2 className="section-heading" style={{ marginTop: 2 }}>
        {t('personal_plans_count', personalPlans.length)}
      </h2>

      {categoryGroups.length === 0 ? (
        <div className="empty-state">
          <span>{t('personal_plans_empty')}</span>
        </div>
      ) : (
        <div className="col" style={{ gap: 12 }}>
          {categoryGroups.map((group) => {
            const catStyle = categoryColorStyle(group.category, darkTheme);
            return (
              <div key={group.category} className="col" style={{ gap: 8 }}>
                <div className="row-between">
                  <span
                    className="plan-cat-pill"
                    style={{
                      background: catStyle.container,
                      color: catStyle.onContainer,
                      borderColor: `${catStyle.accent}59`,
                    }}
                  >
                    {t(categoryLabelKey(group.category))} ({group.plans.length})
                  </span>
                  <button
                    type="button"
                    className="icon-btn icon-btn--sm"
                    aria-label={t('btn_add_personal_plan')}
                    style={{ color: catStyle.accent }}
                    onClick={() => onAddPlanWithCategory(group.category)}
                  >
                    <Icon name="add" size={20} />
                  </button>
                </div>

                <div className="cards-grid">
                  {group.plans.map((plan) => {
                    const cardKey = `plan_${plan.id}`;
                    const sig = `${plan.title}|${plan.description}`;
                    const isExpanded = expandedCards[cardKey] === sig;
                    return (
                      <PersonalPlanCard
                        key={cardKey}
                        plan={plan}
                        catAccent={catStyle.accent}
                        isExpanded={isExpanded}
                        onToggleExpand={() =>
                          setExpandedCards((prev) => {
                            const next = { ...prev };
                            if (next[cardKey] === sig) delete next[cardKey];
                            else next[cardKey] = sig;
                            return next;
                          })
                        }
                        onToggleDone={(checked) => void handleToggleDoneWithUndo(plan, checked)}
                        onEdit={() => onEditPlan(plan)}
                        onDelete={() => onDeletePlan(plan)}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showPrivacyConfirm && (
        <ConfirmDialog
          title={t('gemini_privacy_warning_title')}
          message={t('gemini_privacy_warning_body')}
          confirmLabel={t('btn_send_to_gemini')}
          danger={false}
          onCancel={() => setShowPrivacyConfirm(false)}
          onConfirm={() => {
            markFirstGeminiWarningSeen();
            setShowPrivacyConfirm(false);
            void executeBrainDumpOrganize();
          }}
        />
      )}

      {previewDrafts && (
        <BrainDumpPreviewDialog
          initialItems={previewDrafts}
          onDismiss={() => setPreviewDrafts(null)}
          onConfirmSave={async (draftsToSave) => {
            const newPlans = toPersonalPlans(draftsToSave);
            if (newPlans.length > 0) {
              await onAddPlansBatch(newPlans);
              setBrainDumpText('');
              setBrainDumpError(null);
              onShowSnackbar(t('snackbar_brain_dump_saved', newPlans.length));
            }
            setPreviewDrafts(null);
          }}
        />
      )}
    </div>
  );
}

function PersonalPlanCard({
  plan,
  catAccent,
  isExpanded,
  onToggleExpand,
  onToggleDone,
  onEdit,
  onDelete,
}: {
  plan: PersonalPlan;
  catAccent: string;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onToggleDone: (checked: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { t } = useI18n();
  const { containerRef, hasOverflow } = useCardOverflow(
    `${plan.title}|${plan.description}`,
    isExpanded
  );
  const isUrgent = normalizePlanUrgency(plan.urgency) === 'URGENT';

  return (
    <article
      ref={containerRef}
      className={`card card--interactive col ${plan.isDone ? 'card--muted' : ''}`}
      style={{
        padding: 12,
        gap: 6,
        borderWidth: isUrgent && !plan.isDone ? 1.5 : 1,
        borderColor: isUrgent && !plan.isDone ? 'var(--urgent-border)' : undefined,
      }}
      onClick={onEdit}
    >
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <input
          type="checkbox"
          className="checkbox"
          checked={plan.isDone}
          aria-label={plan.title}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => onToggleDone(e.target.checked)}
        />
        <div className="flex-1 col" style={{ gap: 3 }}>
          {isUrgent && !plan.isDone && (
            <span className="badge badge--danger" style={{ alignSelf: 'flex-start', marginBottom: 2 }}>
              {t('plan_urgency_urgent')}
            </span>
          )}
          <h3
            className={`card-title ${isExpanded ? '' : 'line-clamp-2'}`}
            data-clamp="true"
            style={{
              textDecoration: plan.isDone ? 'line-through' : 'none',
              color: plan.isDone ? 'var(--on-surface-variant)' : undefined,
            }}
          >
            {plan.title}
          </h3>
          {plan.description.trim() && (
            <p
              className={`text-sm text-muted ${isExpanded ? '' : 'line-clamp-2'}`}
              data-clamp="true"
              style={{ margin: 0, whiteSpace: 'pre-line', wordBreak: 'break-word' }}
            >
              {plan.description}
            </p>
          )}
          {plan.date.trim() && (
            <span className="row text-xs" style={{ gap: 4, marginTop: 2, color: catAccent }}>
              <Icon name="calendar" size={12} />
              {plan.date}
            </span>
          )}
        </div>

        <div className="row" style={{ gap: 2, flexShrink: 0 }}>
          <button
            type="button"
            className="icon-btn icon-btn--sm"
            aria-label={t('cd_edit')}
            onClick={(e) => {
              e.stopPropagation();
              onEdit();
            }}
          >
            <Icon name="edit_note" size={18} />
          </button>
          <button
            type="button"
            className="icon-btn icon-btn--sm"
            aria-label={t('cd_delete')}
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
          >
            <Icon name="delete" size={18} />
          </button>
        </div>
      </div>

      {hasOverflow && (
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <ExpandCollapseButton isExpanded={isExpanded} onToggle={onToggleExpand} />
        </div>
      )}
    </article>
  );
}

function BrainDumpPreviewDialog({
  initialItems,
  onDismiss,
  onConfirmSave,
}: {
  initialItems: BrainDumpDraftItem[];
  onDismiss: () => void;
  onConfirmSave: (items: BrainDumpDraftItem[]) => Promise<void>;
}) {
  const { t } = useI18n();
  const [drafts, setDrafts] = useState<BrainDumpDraftItem[]>(() => initialItems);
  const [saving, setSaving] = useState(false);

  const validCount = drafts.filter((d) => d.title.trim().length > 0).length;

  const updateDraft = (localId: number, patch: Partial<BrainDumpDraftItem>) => {
    setDrafts((prev) => prev.map((d) => (d.localId === localId ? { ...d, ...patch } : d)));
  };

  const removeDraft = (localId: number) => {
    setDrafts((prev) => prev.filter((d) => d.localId !== localId));
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={onDismiss}>
      <div
        className="modal-card modal-card--wide"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 className="modal-title">{t('brain_dump_preview_title', drafts.length)}</h2>
          <button
            type="button"
            className="icon-btn icon-btn--sm"
            aria-label={t('btn_close')}
            onClick={onDismiss}
          >
            <Icon name="close" size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ gap: 10 }}>
          <p className="text-xs text-muted" style={{ margin: 0 }}>
            {t('brain_dump_preview_desc')}
          </p>

          {drafts.map((draft) => {
            const isUrgent = normalizePlanUrgency(draft.urgency) === 'URGENT';
            return (
              <div key={draft.localId} className="brain-dump-draft-card col" style={{ gap: 8 }}>
                <div className="row-between" style={{ gap: 6 }}>
                  <div className="chip-scroll" style={{ flex: 1 }}>
                    {ALL_PLAN_CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        className={`chip ${normalizePlanCategory(draft.category) === cat ? 'selected' : ''}`}
                        onClick={() => updateDraft(draft.localId, { category: cat })}
                      >
                        {t(categoryLabelKey(cat))}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="icon-btn icon-btn--sm"
                    aria-label={t('cd_delete')}
                    onClick={() => removeDraft(draft.localId)}
                  >
                    <Icon name="delete" size={18} />
                  </button>
                </div>

                <label className="field">
                  <span className="field-label">{t('label_plan_title_required')}</span>
                  <input
                    type="text"
                    className="input"
                    value={draft.title}
                    onChange={(e) => updateDraft(draft.localId, { title: e.target.value })}
                  />
                </label>

                <div className="row" style={{ gap: 8, alignItems: 'flex-end' }}>
                  <label className="field" style={{ flex: 1 }}>
                    <span className="field-label">{t('label_plan_date')}</span>
                    <input
                      type="text"
                      className="input"
                      value={draft.date}
                      onChange={(e) => updateDraft(draft.localId, { date: e.target.value })}
                    />
                  </label>
                  <button
                    type="button"
                    className={`chip ${isUrgent ? 'selected' : ''}`}
                    style={{
                      minHeight: 42,
                      borderColor: isUrgent ? 'var(--error)' : undefined,
                      background: isUrgent ? 'var(--error-container)' : undefined,
                      color: isUrgent ? 'var(--on-error-container)' : undefined,
                    }}
                    onClick={() =>
                      updateDraft(draft.localId, { urgency: isUrgent ? 'NORMAL' : 'URGENT' })
                    }
                  >
                    {t('plan_urgency_urgent')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn--text" onClick={onDismiss}>
            {t('btn_cancel')}
          </button>
          <button
            type="button"
            className="btn btn--primary"
            disabled={validCount === 0 || saving}
            onClick={async () => {
              if (saving) return;
              setSaving(true);
              try {
                await onConfirmSave(drafts);
              } finally {
                setSaving(false);
              }
            }}
          >
            {t('btn_save_plans_count', validCount)}
          </button>
        </div>
      </div>
    </div>
  );
}
