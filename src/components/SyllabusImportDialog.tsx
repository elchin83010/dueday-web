import { useState } from 'react';
import { useI18n } from '../i18n/I18nContext';
import type { ScheduleItem } from '../types/models';
import {
  formatUtcDdMmYyyy,
  formatUtcIsoDate,
  isHighPriority,
  parseUtcDateString,
} from '../utils/dateAndPriority';
import {
  calculateWeeklyHoursFromSchedule,
  formatCleanNumber,
  normalizeSubjectName,
} from '../utils/studyCalculations';
import {
  isDuplicateDeadline,
  type EditableSyllabusComponent,
  type EditableSyllabusResult,
  type SyllabusFileEntry,
} from '../utils/syllabusImporter';
import { Icon } from './Icons';

interface SyllabusImportDialogProps {
  files: SyllabusFileEntry[];
  scheduleItems: ScheduleItem[];
  existingSubjectNames: Set<string>;
  existingDeadlineKeys: {
    sourceKeys: Set<string>;
    goalMillisPairs: Set<string>;
  };
  isSaving: boolean;
  onUpdateFile: (updated: SyllabusFileEntry) => void;
  onRetryFile: (entryId: number) => void;
  onRemoveFile: (entryId: number) => void;
  onAddMoreFiles: () => void;
  onDismiss: () => void;
  onSaveAll: () => void;
}

function QuoteBox({ quote }: { quote: string }) {
  const { t } = useI18n();
  if (!quote.trim()) return null;
  return <div className="syllabus-quote">{t('syllabus_quote_prefix', quote)}</div>;
}

export function SyllabusImportDialog({
  files,
  scheduleItems,
  existingSubjectNames,
  existingDeadlineKeys,
  isSaving,
  onUpdateFile,
  onRetryFile,
  onRemoveFile,
  onAddMoreFiles,
  onDismiss,
  onSaveAll,
}: SyllabusImportDialogProps) {
  const { t } = useI18n();
  const [nextLocalId, setNextLocalId] = useState(100_000);

  const processedCount = files.filter(
    (f) => f.status === 'SUCCESS' || f.status === 'ERROR'
  ).length;
  const hasActiveProcessing = files.some(
    (f) => f.status === 'PENDING' || f.status === 'PROCESSING'
  );
  const readyToSaveCount = files.filter(
    (f) => f.status === 'SUCCESS' && f.includeInSave && f.result !== null
  ).length;

  const updateDraft = (entry: SyllabusFileEntry, nextDraft: EditableSyllabusResult) => {
    onUpdateFile({ ...entry, result: nextDraft });
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      onClick={() => {
        if (!isSaving) onDismiss();
      }}
    >
      <div
        className="modal-card modal-card--wide"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 className="modal-title">{t('syllabus_dialog_title')}</h2>
          <div className="row" style={{ gap: 4 }}>
            <button
              type="button"
              className="btn btn--text btn--sm"
              disabled={isSaving}
              onClick={onAddMoreFiles}
            >
              {t('btn_add_more_files')}
            </button>
            <button
              type="button"
              className="icon-btn icon-btn--sm"
              disabled={isSaving}
              aria-label={t('btn_close')}
              onClick={onDismiss}
            >
              <Icon name="close" size={18} />
            </button>
          </div>
        </div>

        {hasActiveProcessing && (
          <div
            className="col"
            style={{
              padding: '8px 16px',
              borderBottom: '1px solid var(--outline-variant)',
              gap: 6,
            }}
          >
            <span className="text-xs text-accent" style={{ fontWeight: 600 }}>
              {t('syllabus_processing_progress', processedCount, files.length)}
            </span>
            <div className="progress-track">
              <div
                className="progress-fill"
                style={{
                  width: `${Math.max(12, (processedCount / Math.max(1, files.length)) * 100)}%`,
                  background: 'var(--accent)',
                }}
              />
            </div>
          </div>
        )}

        <div className="modal-body" style={{ gap: 14 }}>
          {files.map((entry) => {
            const statusText =
              entry.status === 'PENDING'
                ? t('syllabus_status_pending')
                : entry.status === 'PROCESSING'
                  ? t('syllabus_status_processing')
                  : entry.status === 'SUCCESS'
                    ? t('syllabus_status_ready')
                    : t('syllabus_status_error');

            const statusColor =
              entry.status === 'ERROR'
                ? 'var(--error)'
                : entry.status === 'SUCCESS'
                  ? 'var(--success)'
                  : 'var(--accent)';

            const draft = entry.result;

            return (
              <section key={entry.id} className="card col" style={{ gap: 10, padding: 12 }}>
                <div className="row-between">
                  <div className="flex-1 col" style={{ gap: 2 }}>
                    <strong
                      style={{
                        fontSize: 14.5,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {entry.fileName}
                    </strong>
                    <span className="text-xs" style={{ color: statusColor, fontWeight: 600 }}>
                      {statusText}
                    </span>
                  </div>

                  <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                    {entry.status === 'PROCESSING' && (
                      <span className="spinner" style={{ color: 'var(--accent)' }} />
                    )}
                    {entry.status === 'ERROR' && (
                      <button
                        type="button"
                        className="btn btn--tonal btn--sm"
                        disabled={isSaving}
                        onClick={() => onRetryFile(entry.id)}
                      >
                        {t('btn_retry')}
                      </button>
                    )}
                    <button
                      type="button"
                      className="icon-btn icon-btn--sm"
                      disabled={isSaving || entry.status === 'PROCESSING'}
                      aria-label={t('cd_delete')}
                      onClick={() => onRemoveFile(entry.id)}
                    >
                      <Icon name="delete" size={16} />
                    </button>
                  </div>
                </div>

                {entry.status === 'ERROR' && entry.errorMessage && (
                  <div className="status-banner status-banner--error">{entry.errorMessage}</div>
                )}

                {entry.status === 'SUCCESS' && draft && (
                  <div className="col" style={{ gap: 10 }}>
                    <label className="row text-sm" style={{ cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        className="checkbox"
                        checked={entry.includeInSave}
                        onChange={(e) =>
                          onUpdateFile({ ...entry, includeInSave: e.target.checked })
                        }
                      />
                      <span>{t('syllabus_include_file')}</span>
                    </label>

                    {/* 1. Subject */}
                    <span className="syllabus-section-title">{t('syllabus_section_subject')}</span>
                    <label className="field">
                      <span className="field-label">{t('label_subject')}</span>
                      <input
                        type="text"
                        className="input"
                        value={draft.subjectName}
                        onChange={(e) =>
                          updateDraft(entry, { ...draft, subjectName: e.target.value })
                        }
                      />
                    </label>
                    {existingSubjectNames.has(normalizeSubjectName(draft.subjectName)) && (
                      <span className="text-xs text-accent">
                        {t('syllabus_subject_exists_badge')}
                      </span>
                    )}
                    <QuoteBox quote={draft.subjectQuote} />

                    <hr className="divider" />

                    {/* 2. Attendance & hours */}
                    <span className="syllabus-section-title">
                      {t('syllabus_section_attendance')}
                    </span>
                    <div className="row">
                      <label className="field" style={{ flex: 1 }}>
                        <span className="field-label">
                          {t('label_weeks_required').replace(' *', '')}
                        </span>
                        <input
                          type="text"
                          inputMode="numeric"
                          className="input"
                          value={draft.weeksText}
                          placeholder={t('syllabus_placeholder_weeks_default')}
                          onChange={(e) =>
                            updateDraft(entry, { ...draft, weeksText: e.target.value })
                          }
                        />
                      </label>
                      <label className="field" style={{ flex: 1 }}>
                        <span className="field-label">
                          {t('label_hours_per_week_required').replace(' *', '')}
                        </span>
                        <input
                          type="text"
                          inputMode="decimal"
                          className="input"
                          value={draft.hoursPerWeekText}
                          onChange={(e) =>
                            updateDraft(entry, { ...draft, hoursPerWeekText: e.target.value })
                          }
                        />
                      </label>
                    </div>

                    {(() => {
                      const schedHours = calculateWeeklyHoursFromSchedule(
                        draft.subjectName,
                        scheduleItems
                      );
                      if (!draft.hoursPerWeekText.trim() && schedHours > 0) {
                        return (
                          <button
                            type="button"
                            className="btn btn--text btn--sm"
                            style={{ alignSelf: 'flex-start' }}
                            onClick={() =>
                              updateDraft(entry, {
                                ...draft,
                                hoursPerWeekText: formatCleanNumber(schedHours),
                              })
                            }
                          >
                            {t('btn_fill_from_schedule', formatCleanNumber(schedHours))}
                          </button>
                        );
                      }
                      return null;
                    })()}

                    <QuoteBox quote={draft.weeksQuote} />
                    <QuoteBox quote={draft.hoursQuote} />

                    <div className="row">
                      <label className="field" style={{ flex: 0.9 }}>
                        <span className="field-label">{t('label_min_attendance_optional')}</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          className="input"
                          value={draft.minAttendanceText}
                          onChange={(e) =>
                            updateDraft(entry, { ...draft, minAttendanceText: e.target.value })
                          }
                        />
                      </label>
                      <label className="field" style={{ flex: 1.3 }}>
                        <span className="field-label">{t('syllabus_label_attendance_rule')}</span>
                        <input
                          type="text"
                          className="input"
                          value={draft.attendanceRuleText}
                          onChange={(e) =>
                            updateDraft(entry, { ...draft, attendanceRuleText: e.target.value })
                          }
                        />
                      </label>
                    </div>
                    <QuoteBox quote={draft.attendanceQuote} />

                    <hr className="divider" />

                    {/* 3. Grade components */}
                    <div className="row-between">
                      <span className="syllabus-section-title">
                        {t('syllabus_section_components', draft.components.length)}
                      </span>
                      {draft.components.length > 0 &&
                        (() => {
                          const weightSum = draft.components.reduce((acc, c) => {
                            const v = Number(c.weightText.trim().replace(',', '.'));
                            return acc + (Number.isFinite(v) ? v : 0);
                          }, 0);
                          const valid = Math.abs(weightSum - 100) < 0.01;
                          return (
                            <span
                              className="text-xs"
                              style={{
                                fontWeight: 650,
                                color: valid ? 'var(--success)' : 'var(--amber)',
                              }}
                            >
                              {valid
                                ? t('grades_weight_valid')
                                : `${formatCleanNumber(weightSum)}%`}
                            </span>
                          );
                        })()}
                    </div>

                    {draft.components.length === 0 ? (
                      <span className="text-xs text-muted">{t('syllabus_empty_components')}</span>
                    ) : (
                      <div className="col" style={{ gap: 8 }}>
                        {draft.components.map((comp) => (
                          <div key={comp.id} className="syllabus-subitem">
                            <div className="row" style={{ gap: 6 }}>
                              <input
                                type="text"
                                className="input"
                                style={{ flex: 1.5 }}
                                value={comp.name}
                                placeholder={t('label_component_name_required').replace(' *', '')}
                                onChange={(e) =>
                                  updateDraft(entry, {
                                    ...draft,
                                    components: draft.components.map((c) =>
                                      c.id === comp.id ? { ...c, name: e.target.value } : c
                                    ),
                                  })
                                }
                              />
                              <input
                                type="text"
                                inputMode="decimal"
                                className="input"
                                style={{ flex: 0.65 }}
                                value={comp.weightText}
                                placeholder="%"
                                onChange={(e) =>
                                  updateDraft(entry, {
                                    ...draft,
                                    components: draft.components.map((c) =>
                                      c.id === comp.id ? { ...c, weightText: e.target.value } : c
                                    ),
                                  })
                                }
                              />
                              <button
                                type="button"
                                className="icon-btn icon-btn--sm"
                                aria-label={t('cd_delete')}
                                onClick={() =>
                                  updateDraft(entry, {
                                    ...draft,
                                    components: draft.components.filter((c) => c.id !== comp.id),
                                  })
                                }
                              >
                                <Icon name="delete" size={16} />
                              </button>
                            </div>
                            <QuoteBox quote={comp.quote} />
                          </div>
                        ))}
                      </div>
                    )}

                    <button
                      type="button"
                      className="btn btn--text btn--sm"
                      style={{ alignSelf: 'flex-start' }}
                      onClick={() => {
                        const newComp: EditableSyllabusComponent = {
                          id: nextLocalId,
                          name: '',
                          weightText: '',
                          quote: '',
                        };
                        setNextLocalId((v) => v + 1);
                        updateDraft(entry, {
                          ...draft,
                          components: [...draft.components, newComp],
                        });
                      }}
                    >
                      {t('btn_add_component')}
                    </button>

                    <hr className="divider" />

                    {/* 4. Optional dated exam deadlines */}
                    <span className="syllabus-section-title">
                      {t('syllabus_section_deadlines', draft.deadlines.length)}
                    </span>

                    {draft.deadlines.length === 0 ? (
                      <span className="text-xs text-muted">{t('syllabus_empty_deadlines')}</span>
                    ) : (
                      <div className="col" style={{ gap: 8 }}>
                        <span className="text-xs text-muted">
                          {t('syllabus_deadlines_optional_hint')}
                        </span>
                        {draft.deadlines.map((dl) => {
                          const isDup = isDuplicateDeadline(
                            dl.title,
                            dl.date,
                            dl.dateMillis,
                            existingDeadlineKeys.sourceKeys,
                            existingDeadlineKeys.goalMillisPairs
                          );
                          const isHigh = isHighPriority(dl.priority);
                          const isoVal = dl.dateMillis > 0 ? formatUtcIsoDate(dl.dateMillis) : '';

                          return (
                            <div key={dl.id} className="syllabus-subitem">
                              <div className="row-between">
                                <div className="row" style={{ gap: 8 }}>
                                  <input
                                    type="checkbox"
                                    className="checkbox"
                                    checked={dl.included}
                                    onChange={(e) =>
                                      updateDraft(entry, {
                                        ...draft,
                                        deadlines: draft.deadlines.map((item) =>
                                          item.id === dl.id
                                            ? { ...item, included: e.target.checked }
                                            : item
                                        ),
                                      })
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
                                    updateDraft(entry, {
                                      ...draft,
                                      deadlines: draft.deadlines.filter((item) => item.id !== dl.id),
                                    })
                                  }
                                >
                                  <Icon name="delete" size={16} />
                                </button>
                              </div>

                              <input
                                type="text"
                                className="input"
                                value={dl.title}
                                placeholder={t('label_goal_required').replace(' *', '')}
                                onChange={(e) =>
                                  updateDraft(entry, {
                                    ...draft,
                                    deadlines: draft.deadlines.map((item) =>
                                      item.id === dl.id ? { ...item, title: e.target.value } : item
                                    ),
                                  })
                                }
                              />

                              <input
                                type="text"
                                className="input"
                                value={dl.deliverable}
                                placeholder={t('label_what_to_submit_required').replace(' *', '')}
                                onChange={(e) =>
                                  updateDraft(entry, {
                                    ...draft,
                                    deadlines: draft.deadlines.map((item) =>
                                      item.id === dl.id
                                        ? { ...item, deliverable: e.target.value }
                                        : item
                                    ),
                                  })
                                }
                              />

                              <div className="row">
                                <input
                                  type="date"
                                  className="input"
                                  style={{ flex: 1 }}
                                  value={isoVal}
                                  onChange={(e) => {
                                    const ms = parseUtcDateString(e.target.value);
                                    const formatted = ms > 0 ? formatUtcDdMmYyyy(ms) : '';
                                    updateDraft(entry, {
                                      ...draft,
                                      deadlines: draft.deadlines.map((item) =>
                                        item.id === dl.id
                                          ? { ...item, date: formatted, dateMillis: ms }
                                          : item
                                      ),
                                    });
                                  }}
                                />

                                <button
                                  type="button"
                                  className={`chip ${isHigh ? 'selected-danger' : 'selected'}`}
                                  onClick={() =>
                                    updateDraft(entry, {
                                      ...draft,
                                      deadlines: draft.deadlines.map((item) =>
                                        item.id === dl.id
                                          ? { ...item, priority: isHigh ? 'MEDIUM' : 'HIGH' }
                                          : item
                                      ),
                                    })
                                  }
                                >
                                  {t(isHigh ? 'priority_high' : 'priority_medium')}
                                </button>
                              </div>

                              <QuoteBox quote={dl.quote} />
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn btn--outlined"
            style={{ flex: 1 }}
            disabled={isSaving}
            onClick={onDismiss}
          >
            {t('btn_cancel')}
          </button>
          <button
            type="button"
            className="btn btn--primary"
            style={{ flex: 1.4 }}
            disabled={readyToSaveCount === 0 || isSaving}
            onClick={onSaveAll}
          >
            {isSaving ? <span className="spinner" /> : t('btn_save_syllabus', readyToSaveCount)}
          </button>
        </div>
      </div>
    </div>
  );
}
