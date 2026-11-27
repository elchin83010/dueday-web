import { useMemo, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ExpandCollapseButton, useCardOverflow } from '../components/ExpandableText';
import { Icon } from '../components/Icons';
import { useI18n } from '../i18n/I18nContext';
import type { TranslationKey } from '../i18n/translations';
import type { PersonalPlan, PlansSubTab, ScheduleItem } from '../types/models';
import { getTodayDayOfWeek } from '../utils/dateAndPriority';

export const DAY_SHORT_KEYS: Array<{ day: number; key: TranslationKey }> = [
  { day: 1, key: 'day_short_mon' },
  { day: 2, key: 'day_short_tue' },
  { day: 3, key: 'day_short_wed' },
  { day: 4, key: 'day_short_thu' },
  { day: 5, key: 'day_short_fri' },
  { day: 6, key: 'day_short_sat' },
  { day: 7, key: 'day_short_sun' },
];

export const DAY_FULL_KEYS: Record<number, TranslationKey> = {
  1: 'day_full_mon',
  2: 'day_full_tue',
  3: 'day_full_wed',
  4: 'day_full_thu',
  5: 'day_full_fri',
  6: 'day_full_sat',
  7: 'day_full_sun',
};

interface PlansScreenProps {
  scheduleItems: ScheduleItem[];
  personalPlans: PersonalPlan[];
  onAddClass: (item: Omit<ScheduleItem, 'id'>) => Promise<void>;
  onUpdateClass: (item: ScheduleItem) => Promise<void>;
  onDeleteClass: (id: number) => Promise<void>;
  onAddPlan: (item: Omit<PersonalPlan, 'id'>) => Promise<void>;
  onUpdatePlan: (item: PersonalPlan) => Promise<void>;
  onDeletePlan: (id: number) => Promise<void>;
  onUploadSchedule?: () => void;
  isRecognizingSchedule?: boolean;
}

export function PlansScreen({
  scheduleItems,
  personalPlans,
  onAddClass,
  onUpdateClass,
  onDeleteClass,
  onAddPlan,
  onUpdatePlan,
  onDeletePlan,
  onUploadSchedule,
  isRecognizingSchedule = false,
}: PlansScreenProps) {
  const { t } = useI18n();
  const [subTab, setSubTab] = useState<PlansSubTab>('SCHEDULE');
  const todayDayOfWeek = useMemo(() => getTodayDayOfWeek(), []);
  const [selectedDay, setSelectedDay] = useState<number>(todayDayOfWeek);

  const [classDialogOpen, setClassDialogOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<ScheduleItem | null>(null);
  const [classToDelete, setClassToDelete] = useState<ScheduleItem | null>(null);

  const [planDialogOpen, setPlanDialogOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<PersonalPlan | null>(null);
  const [planToDelete, setPlanToDelete] = useState<PersonalPlan | null>(null);

  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});

  const dayClasses = useMemo(
    () =>
      scheduleItems
        .filter((s) => s.dayOfWeek === selectedDay)
        .sort((a, b) => a.time.localeCompare(b.time) || a.id - b.id),
    [scheduleItems, selectedDay]
  );

  const toggleExpanded = (key: string) => {
    setExpandedCards((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <>
      <div className="sub-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'SCHEDULE'}
          className={`sub-tab ${subTab === 'SCHEDULE' ? 'active' : ''}`}
          onClick={() => setSubTab('SCHEDULE')}
        >
          <Icon name="calendar" size={18} />
          <span>{t('plans_tab_schedule')}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'PERSONAL'}
          className={`sub-tab ${subTab === 'PERSONAL' ? 'active' : ''}`}
          onClick={() => setSubTab('PERSONAL')}
        >
          <Icon name="person" size={18} />
          <span>{t('plans_tab_personal')}</span>
        </button>
      </div>

      {subTab === 'SCHEDULE' ? (
        <div className="page-container">
          <div className="row">
            <button
              type="button"
              className="btn btn--primary"
              style={{ flex: 1 }}
              onClick={() => {
                setEditingClass(null);
                setClassDialogOpen(true);
              }}
            >
              <Icon name="add_task" size={18} />
              <span>{t('btn_add_class')}</span>
            </button>
            {onUploadSchedule && (
              <button
                type="button"
                className="btn btn--tonal"
                style={{ flex: 1.3 }}
                disabled={isRecognizingSchedule}
                onClick={onUploadSchedule}
              >
                {isRecognizingSchedule ? (
                  <>
                    <span className="spinner" />
                    <span>{t('status_recognizing')}</span>
                  </>
                ) : (
                  <>
                    <Icon name="upload_file" size={18} />
                    <span>{t('btn_upload')}</span>
                  </>
                )}
              </button>
            )}
          </div>

          <div className="col" style={{ gap: 6 }}>
            <span className="field-label">{t('label_day_of_week')}</span>
            <div className="day-grid">
              {DAY_SHORT_KEYS.map(({ day, key }) => {
                const isToday = day === todayDayOfWeek;
                return (
                  <button
                    key={day}
                    type="button"
                    className={`day-chip ${selectedDay === day ? 'selected' : ''}`}
                    onClick={() => setSelectedDay(day)}
                  >
                    {isToday ? `${t(key)}•` : t(key)}
                  </button>
                );
              })}
            </div>
          </div>

          <h2 className="section-heading">
            {t(DAY_FULL_KEYS[selectedDay] ?? 'day_full_mon')} ({dayClasses.length})
          </h2>

          {dayClasses.length === 0 ? (
            <div className="empty-state">
              <Icon name="calendar" size={44} style={{ color: 'var(--outline)' }} />
              <span>{t('schedule_empty')}</span>
            </div>
          ) : (
            <div className="col" style={{ gap: 8 }}>
              {dayClasses.map((item) => {
                const cardKey = `sched_${item.id}`;
                return (
                  <ScheduleCard
                    key={cardKey}
                    item={item}
                    isExpanded={Boolean(expandedCards[cardKey])}
                    onToggleExpand={() => toggleExpanded(cardKey)}
                    onEdit={() => {
                      setEditingClass(item);
                      setClassDialogOpen(true);
                    }}
                    onDelete={() => setClassToDelete(item)}
                  />
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="page-container">
          <button
            type="button"
            className="btn btn--primary btn--full"
            onClick={() => {
              setEditingPlan(null);
              setPlanDialogOpen(true);
            }}
          >
            <Icon name="add_task" size={18} />
            <span>{t('btn_add_personal_plan')}</span>
          </button>

          <h2 className="section-heading">{t('personal_plans_count', personalPlans.length)}</h2>

          {personalPlans.length === 0 ? (
            <div className="empty-state">
              <Icon name="edit_note" size={44} style={{ color: 'var(--outline)' }} />
              <span>{t('personal_plans_empty')}</span>
            </div>
          ) : (
            <div className="col" style={{ gap: 8 }}>
              {personalPlans.map((plan) => {
                const cardKey = `plan_${plan.id}`;
                return (
                  <PersonalPlanCard
                    key={cardKey}
                    plan={plan}
                    isExpanded={Boolean(expandedCards[cardKey])}
                    onToggleExpand={() => toggleExpanded(cardKey)}
                    onToggleDone={(checked) =>
                      void onUpdatePlan({ ...plan, isDone: checked })
                    }
                    onEdit={() => {
                      setEditingPlan(plan);
                      setPlanDialogOpen(true);
                    }}
                    onDelete={() => setPlanToDelete(plan)}
                  />
                );
              })}
            </div>
          )}
        </div>
      )}

      {classDialogOpen && (
        <AddEditClassDialog
          initialItem={editingClass}
          defaultDay={selectedDay}
          onDismiss={() => {
            setClassDialogOpen(false);
            setEditingClass(null);
          }}
          onSave={async (data, existingId) => {
            if (existingId !== undefined) {
              await onUpdateClass({ ...data, id: existingId });
            } else {
              await onAddClass(data);
            }
            setClassDialogOpen(false);
            setEditingClass(null);
          }}
        />
      )}

      {classToDelete && (
        <ConfirmDialog
          title={t('dialog_delete_class_title')}
          message={t('dialog_delete_class_message', classToDelete.subject)}
          onCancel={() => setClassToDelete(null)}
          onConfirm={async () => {
            const target = classToDelete;
            setClassToDelete(null);
            await onDeleteClass(target.id);
          }}
        />
      )}

      {planDialogOpen && (
        <AddEditPlanDialog
          initialItem={editingPlan}
          onDismiss={() => {
            setPlanDialogOpen(false);
            setEditingPlan(null);
          }}
          onSave={async (data, existingId) => {
            if (existingId !== undefined) {
              await onUpdatePlan({ ...data, id: existingId });
            } else {
              await onAddPlan(data);
            }
            setPlanDialogOpen(false);
            setEditingPlan(null);
          }}
        />
      )}

      {planToDelete && (
        <ConfirmDialog
          title={t('dialog_delete_plan_title')}
          message={t('dialog_delete_plan_message', planToDelete.title)}
          onCancel={() => setPlanToDelete(null)}
          onConfirm={async () => {
            const target = planToDelete;
            setPlanToDelete(null);
            await onDeletePlan(target.id);
          }}
        />
      )}
    </>
  );
}

function ScheduleCard({
  item,
  isExpanded,
  onToggleExpand,
  onEdit,
  onDelete,
}: {
  item: ScheduleItem;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { t } = useI18n();
  const { containerRef, hasOverflow } = useCardOverflow(item.subject, isExpanded);

  return (
    <article
      ref={containerRef}
      className="card card--interactive col"
      style={{ padding: 12, gap: 6 }}
      onClick={onEdit}
    >
      <div className="row-between" style={{ alignItems: 'flex-start' }}>
        <h3 className={`card-title ${isExpanded ? '' : 'line-clamp-2'}`} data-clamp="true">
          {item.subject}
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
            <Icon name="block" size={18} />
          </button>
        </div>
      </div>

      {(item.time.trim() || item.classroom.trim() || hasOverflow) && (
        <div className="row-between" style={{ flexWrap: 'wrap' }}>
          <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
            {item.time.trim() && (
              <span className="row text-sm text-accent" style={{ gap: 4, fontWeight: 550 }}>
                <Icon name="schedule" size={14} />
                {item.time}
              </span>
            )}
            {item.classroom.trim() && (
              <span className="row text-sm text-muted" style={{ gap: 4 }}>
                <Icon name="location" size={14} />
                {item.classroom}
              </span>
            )}
          </div>
          {hasOverflow && (
            <ExpandCollapseButton isExpanded={isExpanded} onToggle={onToggleExpand} />
          )}
        </div>
      )}
    </article>
  );
}

function PersonalPlanCard({
  plan,
  isExpanded,
  onToggleExpand,
  onToggleDone,
  onEdit,
  onDelete,
}: {
  plan: PersonalPlan;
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

  return (
    <article
      ref={containerRef}
      className={`card card--interactive col ${plan.isDone ? 'card--muted' : ''}`}
      style={{ padding: 12, gap: 6 }}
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
            <span className="row text-xs text-accent" style={{ gap: 4, marginTop: 2 }}>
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
            <Icon name="block" size={18} />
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

function AddEditClassDialog({
  initialItem,
  defaultDay,
  onDismiss,
  onSave,
}: {
  initialItem: ScheduleItem | null;
  defaultDay: number;
  onDismiss: () => void;
  onSave: (item: Omit<ScheduleItem, 'id'>, existingId?: number) => Promise<void>;
}) {
  const { t } = useI18n();
  const [dayOfWeek, setDayOfWeek] = useState(initialItem?.dayOfWeek ?? defaultDay);
  const [subject, setSubject] = useState(initialItem?.subject ?? '');
  const [time, setTime] = useState(initialItem?.time ?? '');
  const [classroom, setClassroom] = useState(initialItem?.classroom ?? '');
  const [saving, setSaving] = useState(false);

  const canSave = subject.trim().length > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave || saving) return;
    setSaving(true);
    try {
      await onSave(
        {
          dayOfWeek,
          subject: subject.trim(),
          time: time.trim(),
          classroom: classroom.trim(),
        },
        initialItem?.id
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
            {t(initialItem ? 'dialog_edit_class' : 'dialog_new_class')}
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
          <div className="col" style={{ gap: 6 }}>
            <span className="field-label">{t('label_day_of_week')}</span>
            <div className="day-grid">
              {DAY_SHORT_KEYS.map(({ day, key }) => (
                <button
                  key={day}
                  type="button"
                  className={`day-chip ${dayOfWeek === day ? 'selected' : ''}`}
                  onClick={() => setDayOfWeek(day)}
                >
                  {t(key)}
                </button>
              ))}
            </div>
          </div>

          <label className="field">
            <span className="field-label">{t('label_subject_required')}</span>
            <input
              type="text"
              className="input"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={t('placeholder_subject')}
              autoFocus
            />
          </label>

          <label className="field">
            <span className="field-label">{t('label_time')}</span>
            <input
              type="text"
              className="input"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              placeholder={t('placeholder_time')}
            />
          </label>

          <label className="field">
            <span className="field-label">{t('label_classroom')}</span>
            <input
              type="text"
              className="input"
              value={classroom}
              onChange={(e) => setClassroom(e.target.value)}
              placeholder={t('placeholder_classroom')}
            />
          </label>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn--text" onClick={onDismiss}>
            {t('btn_cancel')}
          </button>
          <button type="submit" className="btn btn--primary" disabled={!canSave || saving}>
            {t('btn_save')}
          </button>
        </div>
      </form>
    </div>
  );
}

function AddEditPlanDialog({
  initialItem,
  onDismiss,
  onSave,
}: {
  initialItem: PersonalPlan | null;
  onDismiss: () => void;
  onSave: (item: Omit<PersonalPlan, 'id'>, existingId?: number) => Promise<void>;
}) {
  const { t } = useI18n();
  const [title, setTitle] = useState(initialItem?.title ?? '');
  const [description, setDescription] = useState(initialItem?.description ?? '');
  const [date, setDate] = useState(initialItem?.date ?? '');
  const [saving, setSaving] = useState(false);

  const canSave = title.trim().length > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave || saving) return;
    setSaving(true);
    try {
      await onSave(
        {
          title: title.trim(),
          description: description.trim(),
          date: date.trim(),
          isDone: initialItem?.isDone ?? false,
        },
        initialItem?.id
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
            {t(initialItem ? 'dialog_edit_plan' : 'dialog_new_plan')}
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
            <span className="field-label">{t('label_plan_title_required')}</span>
            <input
              type="text"
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('placeholder_plan_title')}
              autoFocus
            />
          </label>

          <label className="field">
            <span className="field-label">{t('label_plan_desc')}</span>
            <textarea
              className="textarea"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
            />
          </label>

          <label className="field">
            <span className="field-label">{t('label_plan_date')}</span>
            <input
              type="text"
              className="input"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              placeholder={t('placeholder_plan_date')}
            />
          </label>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn--text" onClick={onDismiss}>
            {t('btn_cancel')}
          </button>
          <button type="submit" className="btn btn--primary" disabled={!canSave || saving}>
            {t('btn_save')}
          </button>
        </div>
      </form>
    </div>
  );
}
