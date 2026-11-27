import { useEffect, useMemo, useState } from 'react';
import { useI18n } from '../i18n/I18nContext';
import type { ScheduleItem, StudySubject } from '../types/models';
import {
  calculateWeeklyHoursFromSchedule,
  formatCleanNumber,
  normalizeSubjectName,
} from '../utils/studyCalculations';
import { Icon } from './Icons';

interface AddEditStudySubjectDialogProps {
  initialSubject: StudySubject | null;
  scheduleItems: ScheduleItem[];
  existingSubjectNames: Set<string>;
  onDismiss: () => void;
  onSave: (subject: Omit<StudySubject, 'id'>, existingId?: number) => Promise<void>;
}

function parseDecimal(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function AddEditStudySubjectDialog({
  initialSubject,
  scheduleItems,
  existingSubjectNames,
  onDismiss,
  onSave,
}: AddEditStudySubjectDialogProps) {
  const { t } = useI18n();

  const scheduleSubjects = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const item of scheduleItems) {
      const trimmed = item.subject.trim();
      if (!trimmed) continue;
      const norm = normalizeSubjectName(trimmed);
      if (seen.has(norm)) continue;
      seen.add(norm);
      list.push(trimmed);
    }
    return list.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  }, [scheduleItems]);

  const [name, setName] = useState(initialSubject?.name ?? '');
  const [weeksText, setWeeksText] = useState(String(initialSubject?.weeks ?? 14));
  const [hoursText, setHoursText] = useState(
    initialSubject && initialSubject.hoursPerWeek > 0
      ? formatCleanNumber(initialSubject.hoursPerWeek)
      : ''
  );
  const [hoursManuallyEdited, setHoursManuallyEdited] = useState(initialSubject !== null);
  const [minAttText, setMinAttText] = useState(
    initialSubject?.minAttendancePercent !== null &&
      initialSubject?.minAttendancePercent !== undefined
      ? formatCleanNumber(initialSubject.minAttendancePercent)
      : ''
  );
  const [targetGradeText, setTargetGradeText] = useState(
    initialSubject?.targetGrade !== null && initialSubject?.targetGrade !== undefined
      ? formatCleanNumber(initialSubject.targetGrade)
      : ''
  );
  const [saving, setSaving] = useState(false);

  const scheduleHoursForCurrentName = useMemo(
    () => calculateWeeklyHoursFromSchedule(name, scheduleItems),
    [name, scheduleItems]
  );

  useEffect(() => {
    if (initialSubject === null && !hoursManuallyEdited) {
      setHoursText(
        scheduleHoursForCurrentName > 0 ? formatCleanNumber(scheduleHoursForCurrentName) : ''
      );
    }
  }, [scheduleHoursForCurrentName, initialSubject, hoursManuallyEdited]);

  const weeksInt = /^\d+$/.test(weeksText.trim()) ? Number.parseInt(weeksText.trim(), 10) : null;
  const hoursVal = parseDecimal(hoursText);
  const minAttVal = parseDecimal(minAttText);
  const targetVal = parseDecimal(targetGradeText);

  const isWeeksValid = weeksInt !== null && weeksInt > 0;
  const isHoursValid = hoursText.trim() === '' || (hoursVal !== null && hoursVal >= 0);
  const isMinAttValid =
    minAttText.trim() === '' || (minAttVal !== null && minAttVal >= 0 && minAttVal <= 100);
  const isTargetValid = targetGradeText.trim() === '' || (targetVal !== null && targetVal >= 0);
  const canSave =
    name.trim().length > 0 && isWeeksValid && isHoursValid && isMinAttValid && isTargetValid;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave || saving || weeksInt === null) return;
    setSaving(true);
    try {
      await onSave(
        {
          name: name.trim(),
          weeks: weeksInt,
          hoursPerWeek: hoursVal ?? 0,
          minAttendancePercent: minAttText.trim() === '' ? null : minAttVal,
          missedHours: initialSubject?.missedHours ?? 0,
          targetGrade: targetGradeText.trim() === '' ? null : targetVal,
          attendanceRuleNote: initialSubject?.attendanceRuleNote ?? '',
        },
        initialSubject?.id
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
            {t(initialSubject ? 'dialog_edit_subject' : 'dialog_new_subject')}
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
          {initialSubject === null && scheduleSubjects.length > 0 && (
            <div className="col" style={{ gap: 6 }}>
              <span className="field-label">{t('attendance_pick_from_schedule')}</span>
              <div className="chip-scroll">
                {scheduleSubjects.map((schedName) => {
                  const alreadyExists = existingSubjectNames.has(normalizeSubjectName(schedName));
                  const selected =
                    normalizeSubjectName(name) === normalizeSubjectName(schedName);
                  return (
                    <button
                      key={schedName}
                      type="button"
                      className={`chip ${selected ? 'selected' : ''}`}
                      onClick={() => {
                        setName(schedName);
                        const calcHours = calculateWeeklyHoursFromSchedule(
                          schedName,
                          scheduleItems
                        );
                        if (calcHours > 0) {
                          setHoursText(formatCleanNumber(calcHours));
                          setHoursManuallyEdited(false);
                        }
                      }}
                    >
                      {alreadyExists ? `${schedName} ✓` : schedName}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <label className="field">
            <span className="field-label">{t('label_subject_required')}</span>
            <input
              type="text"
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('placeholder_subject')}
              autoFocus
            />
          </label>

          <div className="row" style={{ alignItems: 'flex-start' }}>
            <label className="field" style={{ flex: 1 }}>
              <span className="field-label">{t('label_weeks_required')}</span>
              <input
                type="text"
                inputMode="numeric"
                className={`input ${!isWeeksValid ? 'error' : ''}`}
                value={weeksText}
                onChange={(e) => setWeeksText(e.target.value)}
              />
            </label>

            <label className="field" style={{ flex: 1.2 }}>
              <span className="field-label">{t('label_hours_per_week_required')}</span>
              <input
                type="text"
                inputMode="decimal"
                className={`input ${!isHoursValid ? 'error' : ''}`}
                value={hoursText}
                onChange={(e) => {
                  setHoursText(e.target.value);
                  setHoursManuallyEdited(true);
                }}
              />
            </label>
          </div>

          {scheduleHoursForCurrentName > 0 && (
            <div className="row-between">
              <span className="text-xs text-accent">
                {t('attendance_schedule_hint', formatCleanNumber(scheduleHoursForCurrentName))}
              </span>
              <button
                type="button"
                className="btn btn--text btn--sm"
                onClick={() => {
                  setHoursText(formatCleanNumber(scheduleHoursForCurrentName));
                  setHoursManuallyEdited(true);
                }}
              >
                {t('btn_fill_from_schedule', formatCleanNumber(scheduleHoursForCurrentName))}
              </button>
            </div>
          )}

          <label className="field">
            <span className="field-label">{t('label_min_attendance_optional')}</span>
            <input
              type="text"
              inputMode="decimal"
              className={`input ${!isMinAttValid ? 'error' : ''}`}
              value={minAttText}
              onChange={(e) => setMinAttText(e.target.value)}
              placeholder="70"
            />
          </label>

          <label className="field">
            <span className="field-label">{t('label_target_grade_optional')}</span>
            <input
              type="text"
              inputMode="decimal"
              className={`input ${!isTargetValid ? 'error' : ''}`}
              value={targetGradeText}
              onChange={(e) => setTargetGradeText(e.target.value)}
              placeholder="85"
            />
          </label>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn--text" onClick={onDismiss}>
            {t('btn_cancel')}
          </button>
          <button type="submit" className="btn btn--primary" disabled={!canSave || saving}>
            {t(initialSubject ? 'btn_save' : 'btn_add')}
          </button>
        </div>
      </form>
    </div>
  );
}
