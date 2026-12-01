import { useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  buildCardContentSignature,
  ExpandCollapseButton,
  useCardOverflow,
  useExpandableCardRegistry,
} from '../components/ExpandableText';
import { Icon } from '../components/Icons';
import { useI18n } from '../i18n/I18nContext';
import type {
  GradeComponent,
  StudySubject,
  StudySubjectWithComponents,
} from '../types/models';
import { calculateGrades, formatCleanNumber } from '../utils/studyCalculations';

interface GradesTabProps {
  subjects: StudySubjectWithComponents[];
  expandable?: ReturnType<typeof useExpandableCardRegistry>;
  onAddSubject: () => void;
  onEditSubject: (subject: StudySubject) => void;
  onDeleteSubject: (subject: StudySubject) => void;
  onUpdateTargetGrade: (subjectId: number, targetGrade: number | null) => Promise<void>;
  onAddComponent: (comp: Omit<GradeComponent, 'id'>) => Promise<void>;
  onUpdateComponent: (comp: GradeComponent) => Promise<void>;
  onDeleteComponent: (id: number) => Promise<void>;
  onUploadSyllabus?: () => void;
}

function parseDecimal(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function GradesTab({
  subjects,
  expandable: externalExpandable,
  onAddSubject,
  onEditSubject,
  onDeleteSubject,
  onUpdateTargetGrade,
  onAddComponent,
  onUpdateComponent,
  onDeleteComponent,
  onUploadSyllabus,
}: GradesTabProps) {
  const { t } = useI18n();
  const localExpandable = useExpandableCardRegistry();
  const expandable = externalExpandable ?? localExpandable;
  const [componentDialogSubject, setComponentDialogSubject] = useState<StudySubject | null>(null);
  const [editingComponent, setEditingComponent] = useState<GradeComponent | null>(null);
  const [componentToDelete, setComponentToDelete] = useState<GradeComponent | null>(null);
  const [targetDialogSubject, setTargetDialogSubject] = useState<StudySubject | null>(null);

  return (
    <div className="page-container">
      <div className="row">
        <button
          type="button"
          className="btn btn--primary"
          style={{ flex: 1, minHeight: 44 }}
          onClick={onAddSubject}
        >
          <Icon name="add_task" size={18} />
          <span>{t('btn_add_subject')}</span>
        </button>
        {onUploadSyllabus && (
          <button
            type="button"
            className="btn btn--tonal"
            style={{ flex: 1.35, minHeight: 44 }}
            onClick={onUploadSyllabus}
          >
            <Icon name="upload_file" size={18} />
            <span>{t('btn_upload_syllabus')}</span>
          </button>
        )}
      </div>

      {subjects.length === 0 ? (
        <div className="empty-state">
          <span>{t('grades_empty')}</span>
        </div>
      ) : (
        <div className="cards-grid">
          {subjects.map((entry) => {
            const cardKey = `grd_${entry.subject.id}`;
            const sig = buildCardContentSignature(
              entry.subject.name,
              ...entry.components.map((c) => c.name)
            );
            return (
              <GradesSubjectCard
                key={cardKey}
                entry={entry}
                isExpanded={expandable.isExpanded(cardKey, sig)}
                onToggleExpand={() => expandable.toggle(cardKey, sig)}
                onEditSubject={() => onEditSubject(entry.subject)}
                onDeleteSubject={() => onDeleteSubject(entry.subject)}
                onOpenTarget={() => setTargetDialogSubject(entry.subject)}
                onAddComponent={() => {
                  setComponentDialogSubject(entry.subject);
                  setEditingComponent(null);
                }}
                onEditComponent={(comp) => {
                  setComponentDialogSubject(entry.subject);
                  setEditingComponent(comp);
                }}
                onDeleteComponent={(comp) => setComponentToDelete(comp)}
              />
            );
          })}
        </div>
      )}

      {componentDialogSubject && (
        <AddEditGradeComponentDialog
          subjectId={componentDialogSubject.id}
          initialComponent={editingComponent}
          nextSortOrder={
            (subjects
              .find((s) => s.subject.id === componentDialogSubject.id)
              ?.components.reduce((max, c) => Math.max(max, c.sortOrder), -1) ?? -1) + 1
          }
          onDismiss={() => {
            setComponentDialogSubject(null);
            setEditingComponent(null);
          }}
          onSave={async (comp, existingId) => {
            if (existingId !== undefined) {
              await onUpdateComponent({ ...comp, id: existingId });
            } else {
              await onAddComponent(comp);
            }
            setComponentDialogSubject(null);
            setEditingComponent(null);
          }}
        />
      )}

      {componentToDelete && (
        <ConfirmDialog
          title={t('dialog_delete_component_title')}
          message={t('dialog_delete_component_message', componentToDelete.name)}
          onCancel={() => setComponentToDelete(null)}
          onConfirm={async () => {
            const target = componentToDelete;
            setComponentToDelete(null);
            await onDeleteComponent(target.id);
          }}
        />
      )}

      {targetDialogSubject && (
        <TargetGradeDialog
          subject={targetDialogSubject}
          onDismiss={() => setTargetDialogSubject(null)}
          onSave={async (target) => {
            await onUpdateTargetGrade(targetDialogSubject.id, target);
            setTargetDialogSubject(null);
          }}
        />
      )}
    </div>
  );
}

interface GradesSubjectCardProps {
  entry: StudySubjectWithComponents;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onEditSubject: () => void;
  onDeleteSubject: () => void;
  onOpenTarget: () => void;
  onAddComponent: () => void;
  onEditComponent: (comp: GradeComponent) => void;
  onDeleteComponent: (comp: GradeComponent) => void;
}

function GradesSubjectCard({
  entry,
  isExpanded,
  onToggleExpand,
  onEditSubject,
  onDeleteSubject,
  onOpenTarget,
  onAddComponent,
  onEditComponent,
  onDeleteComponent,
}: GradesSubjectCardProps) {
  const { t } = useI18n();
  const { subject, components } = entry;
  const summary = calculateGrades(components, subject.targetGrade);
  const { containerRef, hasOverflow } = useCardOverflow(subject.name, isExpanded);

  let weightBannerClass = 'status-banner--neutral';
  let weightBannerText = t('grades_weight_empty');

  if (summary.weightStatus === 'VALID') {
    weightBannerClass = 'status-banner--success';
    weightBannerText = t('grades_weight_valid');
  } else if (summary.weightStatus === 'UNDER_100') {
    weightBannerClass = 'status-banner--amber';
    weightBannerText = t(
      'grades_weight_under',
      formatCleanNumber(summary.totalWeightPercent),
      formatCleanNumber(-summary.weightDeltaFrom100)
    );
  } else if (summary.weightStatus === 'OVER_100') {
    weightBannerClass = 'status-banner--error';
    weightBannerText = t(
      'grades_weight_over',
      formatCleanNumber(summary.totalWeightPercent),
      formatCleanNumber(summary.weightDeltaFrom100)
    );
  }

  let neededMessage: { text: string; color: string } | null = null;
  const targetVal = subject.targetGrade ?? 0;

  switch (summary.targetProgressStatus) {
    case 'NO_TARGET':
      neededMessage = null;
      break;
    case 'WEIGHTS_INVALID':
      neededMessage = { text: t('grades_needed_weights_invalid'), color: 'var(--amber)' };
      break;
    case 'ALL_GRADED_REACHED':
      neededMessage = {
        text: t('grades_needed_all_graded_reached', formatCleanNumber(targetVal)),
        color: 'var(--success)',
      };
      break;
    case 'ALL_GRADED_MISSED':
      neededMessage = {
        text: t('grades_needed_all_graded_missed', formatCleanNumber(targetVal)),
        color: 'var(--error)',
      };
      break;
    case 'ALREADY_SECURED':
      neededMessage = {
        text: t('grades_needed_already_secured', formatCleanNumber(targetVal)),
        color: 'var(--success)',
      };
      break;
    case 'NEEDED':
      neededMessage = {
        text: t(
          'grades_needed_score',
          formatCleanNumber(summary.requiredScoreOnRemaining ?? 0),
          formatCleanNumber(summary.remainingConfiguredWeightPercent)
        ),
        color: 'var(--accent)',
      };
      break;
    case 'UNREACHABLE_OVER_100':
      neededMessage = {
        text: t(
          'grades_needed_unreachable',
          formatCleanNumber(summary.requiredScoreOnRemaining ?? 0),
          formatCleanNumber(summary.remainingConfiguredWeightPercent)
        ),
        color: 'var(--error)',
      };
      break;
  }

  return (
    <article
      ref={containerRef}
      className="card card--interactive col"
      style={{ gap: 10 }}
      onClick={onEditSubject}
    >
      <div className="row-between" style={{ alignItems: 'flex-start' }}>
        <h3 className={`card-title ${isExpanded ? '' : 'line-clamp-2'}`} data-clamp="true">
          {subject.name}
        </h3>
        <div className="row" style={{ gap: 4, flexShrink: 0 }}>
          <button
            type="button"
            className="chip"
            style={{ padding: '4px 9px', fontSize: 12 }}
            onClick={(e) => {
              e.stopPropagation();
              onOpenTarget();
            }}
          >
            {subject.targetGrade !== null
              ? t('grades_target_label', formatCleanNumber(subject.targetGrade))
              : t('grades_target_not_set')}
          </button>
          <button
            type="button"
            className="icon-btn icon-btn--sm"
            aria-label={t('cd_edit')}
            onClick={(e) => {
              e.stopPropagation();
              onEditSubject();
            }}
          >
            <Icon name="edit" size={16} />
          </button>
          <button
            type="button"
            className="icon-btn icon-btn--sm"
            aria-label={t('cd_delete')}
            onClick={(e) => {
              e.stopPropagation();
              onDeleteSubject();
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

      <div className={`status-banner ${weightBannerClass}`}>{weightBannerText}</div>

      <div className="grade-summary-box">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
          <span className="text-sm" style={{ fontWeight: 600 }}>
            {t(
              'grades_current_avg',
              summary.currentAverage !== null ? formatCleanNumber(summary.currentAverage) : '—'
            )}
          </span>
          <span className="text-sm text-accent" style={{ fontWeight: 650 }}>
            {t('grades_current_total', formatCleanNumber(summary.currentTotal))}
          </span>
        </div>
        {neededMessage && (
          <div className="text-xs" style={{ fontWeight: 600, color: neededMessage.color }}>
            {neededMessage.text}
          </div>
        )}
      </div>

      {components.length > 0 && (
        <div className="col" style={{ gap: 8 }}>
          {components.map((comp) => (
            <div
              key={comp.id}
              className="grade-component-row"
              onClick={(e) => {
                e.stopPropagation();
                onEditComponent(comp);
              }}
            >
              <div className="flex-1 col" style={{ gap: 2 }}>
                <span style={{ fontSize: 14, fontWeight: 600 }}>{comp.name}</span>
                <span className="text-xs text-muted">
                  {t('grades_component_weight', formatCleanNumber(comp.weightPercent))}
                </span>
              </div>
              <div className="row" style={{ gap: 4, flexShrink: 0 }}>
                <span
                  className={`badge ${comp.score !== null ? 'badge--primary' : 'badge--secondary'}`}
                  style={{ padding: '4px 8px' }}
                >
                  {comp.score !== null
                    ? t('grades_component_score', formatCleanNumber(comp.score))
                    : t('grades_component_not_graded')}
                </span>
                <button
                  type="button"
                  className="icon-btn icon-btn--sm"
                  aria-label={t('cd_delete')}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteComponent(comp);
                  }}
                >
                  <Icon name="delete" size={18} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <button
        type="button"
        className="btn btn--outlined btn--full"
        onClick={(e) => {
          e.stopPropagation();
          onAddComponent();
        }}
      >
        {t('btn_add_component')}
      </button>
    </article>
  );
}

interface AddEditGradeComponentDialogProps {
  subjectId: number;
  initialComponent: GradeComponent | null;
  nextSortOrder: number;
  onDismiss: () => void;
  onSave: (comp: Omit<GradeComponent, 'id'>, existingId?: number) => Promise<void>;
}

function AddEditGradeComponentDialog({
  subjectId,
  initialComponent,
  nextSortOrder,
  onDismiss,
  onSave,
}: AddEditGradeComponentDialogProps) {
  const { t } = useI18n();
  const [name, setName] = useState(initialComponent?.name ?? '');
  const [weightText, setWeightText] = useState(
    initialComponent ? formatCleanNumber(initialComponent.weightPercent) : ''
  );
  const [scoreText, setScoreText] = useState(
    initialComponent?.score !== null && initialComponent?.score !== undefined
      ? formatCleanNumber(initialComponent.score)
      : ''
  );
  const [saving, setSaving] = useState(false);

  const weightVal = parseDecimal(weightText);
  const scoreVal = parseDecimal(scoreText);

  const isWeightValid = weightVal !== null && weightVal > 0 && weightVal <= 100;
  const isScoreValid = scoreText.trim() === '' || (scoreVal !== null && scoreVal >= 0);
  const canSave = name.trim().length > 0 && isWeightValid && isScoreValid;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave || saving || weightVal === null) return;
    setSaving(true);
    try {
      await onSave(
        {
          subjectId,
          name: name.trim(),
          weightPercent: weightVal,
          score: scoreText.trim() === '' ? null : scoreVal,
          sortOrder: initialComponent?.sortOrder ?? nextSortOrder,
        },
        initialComponent?.id
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={onDismiss}>
      <form
        className="modal-card"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="modal-header">
          <h2 className="modal-title">
            {t(initialComponent ? 'dialog_edit_component' : 'dialog_new_component')}
          </h2>
          <button
            type="button"
            className="icon-btn icon-btn--sm"
            aria-label={t('btn_close')}
            onClick={onDismiss}
          >
            <Icon name="close" size={18} />
          </button>
        </div>

        <div className="modal-body">
          <label className="field">
            <span className="field-label">{t('label_component_name_required')}</span>
            <input
              type="text"
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('placeholder_component_name')}
              autoFocus
            />
          </label>

          <label className="field">
            <span className="field-label">{t('label_component_weight_required')}</span>
            <input
              type="text"
              inputMode="decimal"
              className={`input ${weightText.trim() && !isWeightValid ? 'error' : ''}`}
              value={weightText}
              onChange={(e) => setWeightText(e.target.value)}
              placeholder="30"
            />
          </label>

          <label className="field">
            <span className="field-label">{t('label_component_score_optional')}</span>
            <input
              type="text"
              inputMode="decimal"
              className={`input ${!isScoreValid ? 'error' : ''}`}
              value={scoreText}
              onChange={(e) => setScoreText(e.target.value)}
              placeholder="90"
            />
          </label>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn--text" onClick={onDismiss}>
            {t('btn_cancel')}
          </button>
          <button type="submit" className="btn btn--primary" disabled={!canSave || saving}>
            {t(initialComponent ? 'btn_save' : 'btn_add')}
          </button>
        </div>
      </form>
    </div>
  );
}

interface TargetGradeDialogProps {
  subject: StudySubject;
  onDismiss: () => void;
  onSave: (target: number | null) => Promise<void>;
}

function TargetGradeDialog({ subject, onDismiss, onSave }: TargetGradeDialogProps) {
  const { t } = useI18n();
  const [targetText, setTargetText] = useState(
    subject.targetGrade !== null ? formatCleanNumber(subject.targetGrade) : ''
  );
  const [saving, setSaving] = useState(false);

  const parsed = parseDecimal(targetText);
  const isValid = targetText.trim() === '' || (parsed !== null && parsed >= 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid || saving) return;
    setSaving(true);
    try {
      await onSave(targetText.trim() === '' ? null : parsed);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={onDismiss}>
      <form
        className="modal-card"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="modal-header">
          <h2 className="modal-title">{t('dialog_target_grade_title', subject.name)}</h2>
          <button
            type="button"
            className="icon-btn icon-btn--sm"
            aria-label={t('btn_close')}
            onClick={onDismiss}
          >
            <Icon name="close" size={18} />
          </button>
        </div>

        <div className="modal-body">
          <label className="field">
            <span className="field-label">{t('label_target_grade_optional')}</span>
            <input
              type="text"
              inputMode="decimal"
              className={`input ${!isValid ? 'error' : ''}`}
              value={targetText}
              onChange={(e) => setTargetText(e.target.value)}
              placeholder="85"
              autoFocus
            />
          </label>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn--text" onClick={onDismiss}>
            {t('btn_cancel')}
          </button>
          <button type="submit" className="btn btn--primary" disabled={!isValid || saving}>
            {t('btn_save')}
          </button>
        </div>
      </form>
    </div>
  );
}
