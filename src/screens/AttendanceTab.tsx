import {
  buildCardContentSignature,
  ExpandCollapseButton,
  useCardOverflow,
  useExpandableCardRegistry,
} from '../components/ExpandableText';
import { Icon } from '../components/Icons';
import { useI18n } from '../i18n/I18nContext';
import type { StudySubject, StudySubjectWithComponents } from '../types/models';
import { calculateAttendance, formatCleanNumber } from '../utils/studyCalculations';

interface AttendanceTabProps {
  subjects: StudySubjectWithComponents[];
  expandable?: ReturnType<typeof useExpandableCardRegistry>;
  onAddSubject: () => void;
  onEditSubject: (subject: StudySubject) => void;
  onDeleteSubject: (subject: StudySubject) => void;
  onChangeMissedHours: (subject: StudySubject, delta: number) => Promise<void>;
  onUploadSyllabus?: () => void;
}

export function AttendanceTab({
  subjects,
  expandable: externalExpandable,
  onAddSubject,
  onEditSubject,
  onDeleteSubject,
  onChangeMissedHours,
  onUploadSyllabus,
}: AttendanceTabProps) {
  const { t } = useI18n();
  const localExpandable = useExpandableCardRegistry();
  const expandable = externalExpandable ?? localExpandable;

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
          <span>{t('attendance_empty')}</span>
        </div>
      ) : (
        <div className="cards-grid">
          {subjects.map(({ subject }) => {
            const cardKey = `att_${subject.id}`;
            const sig = buildCardContentSignature(subject.name, subject.attendanceRuleNote);
            return (
              <AttendanceSubjectCard
                key={cardKey}
                subject={subject}
                isExpanded={expandable.isExpanded(cardKey, sig)}
                onToggleExpand={() => expandable.toggle(cardKey, sig)}
                onEdit={() => onEditSubject(subject)}
                onDelete={() => onDeleteSubject(subject)}
                onChangeMissed={(delta) => void onChangeMissedHours(subject, delta)}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

interface AttendanceSubjectCardProps {
  subject: StudySubject;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onChangeMissed: (delta: number) => void;
}

function AttendanceSubjectCard({
  subject,
  isExpanded,
  onToggleExpand,
  onEdit,
  onDelete,
  onChangeMissed,
}: AttendanceSubjectCardProps) {
  const { t } = useI18n();
  const summary = calculateAttendance(
    subject.weeks,
    subject.hoursPerWeek,
    subject.minAttendancePercent,
    subject.missedHours
  );

  const { containerRef, hasOverflow } = useCardOverflow(
    `${subject.name}|${subject.attendanceRuleNote}`,
    isExpanded
  );

  const cardStatusClass =
    summary.status === 'EXCEEDED'
      ? 'card--error'
      : summary.status === 'NEAR_LIMIT'
        ? 'card--amber'
        : '';

  const progress =
    summary.maxAllowedMissedHours > 0
      ? Math.min(1, Math.max(0, summary.missedHours / summary.maxAllowedMissedHours))
      : summary.missedHours > 0
        ? 1
        : 0;

  const progressColor =
    summary.status === 'EXCEEDED'
      ? 'var(--error)'
      : summary.status === 'NEAR_LIMIT'
        ? 'var(--amber)'
        : 'var(--accent)';

  return (
    <article
      ref={containerRef}
      className={`card card--interactive col ${cardStatusClass}`}
      style={{ gap: 8 }}
      onClick={onEdit}
    >
      <div className="row-between" style={{ alignItems: 'flex-start' }}>
        <h3
          className={`card-title ${isExpanded ? '' : 'line-clamp-2'}`}
          data-clamp="true"
        >
          {subject.name}
        </h3>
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
            <Icon name="edit" size={18} />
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

      <div className="row-between" style={{ flexWrap: 'wrap' }}>
        <span className="text-xs text-muted">
          {t(
            'attendance_rule_summary',
            subject.weeks,
            formatCleanNumber(subject.hoursPerWeek),
            formatCleanNumber(summary.totalHours)
          )}
        </span>
        <span className="text-xs text-accent" style={{ fontWeight: 600 }}>
          {subject.minAttendancePercent !== null
            ? t('attendance_min_label', formatCleanNumber(subject.minAttendancePercent))
            : t('attendance_min_not_set')}
        </span>
      </div>

      {subject.attendanceRuleNote.trim() && (
        <p
          className={`text-xs text-muted ${isExpanded ? '' : 'line-clamp-2'}`}
          data-clamp="true"
          style={{ margin: 0 }}
        >
          {subject.attendanceRuleNote}
        </p>
      )}

      {hasOverflow && (
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <ExpandCollapseButton isExpanded={isExpanded} onToggle={onToggleExpand} />
        </div>
      )}

      {summary.status !== 'NOT_CONFIGURED' ? (
        <>
          <div className="progress-track">
            <div
              className="progress-fill"
              style={{ width: `${progress * 100}%`, background: progressColor }}
            />
          </div>

          <div className="row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
            <span className="text-sm" style={{ fontWeight: 600 }}>
              {t(
                'attendance_missed_label',
                summary.missedHours,
                formatCleanNumber(summary.currentAttendancePercent)
              )}
            </span>
            <span
              className="text-sm"
              style={{
                fontWeight: 600,
                color: progressColor,
              }}
            >
              {summary.overLimitHours > 0
                ? t('attendance_over_limit_label', summary.overLimitHours)
                : t('attendance_remaining_label', summary.remainingSkippableHours)}
            </span>
          </div>

          {summary.status === 'NEAR_LIMIT' && (
            <div className="status-banner status-banner--amber">
              {summary.remainingSkippableHours === 0
                ? t('attendance_warning_near_limit_zero')
                : t('attendance_warning_near_limit', summary.remainingSkippableHours)}
            </div>
          )}

          {summary.status === 'EXCEEDED' && (
            <div className="status-banner status-banner--error">
              {t(
                'attendance_warning_exceeded',
                formatCleanNumber(summary.currentAttendancePercent),
                formatCleanNumber(subject.minAttendancePercent ?? 0)
              )}
            </div>
          )}
        </>
      ) : (
        <div
          className="status-banner status-banner--neutral"
          onClick={(e) => {
            e.stopPropagation();
            onEdit();
          }}
        >
          {t('attendance_needs_setup')}
        </div>
      )}

      <div className="row" style={{ marginTop: 2 }}>
        <button
          type="button"
          className="btn btn--outlined"
          style={{ flex: 1 }}
          disabled={subject.missedHours <= 0}
          onClick={(e) => {
            e.stopPropagation();
            onChangeMissed(-1);
          }}
        >
          {t('btn_minus_one_hour')}
        </button>
        <button
          type="button"
          className="btn btn--tonal"
          style={{ flex: 1 }}
          onClick={(e) => {
            e.stopPropagation();
            onChangeMissed(1);
          }}
        >
          {t('btn_plus_one_hour')}
        </button>
      </div>
    </article>
  );
}
