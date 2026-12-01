import { useEffect, useMemo, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Icon } from '../components/Icons';
import { PersonalPlansSection } from '../components/PersonalPlansSection';
import { DAY_FULL_KEYS, DAY_SHORT_KEYS, ScheduleSection } from '../components/ScheduleSection';
import { useI18n } from '../i18n/I18nContext';
import {
  ALL_PLAN_CATEGORIES,
  normalizePlanCategory,
  normalizePlanUrgency,
  type PersonalPlan,
  type PlanCategory,
  type PlanUrgency,
  type PlansSubTab,
  type ScheduleItem,
} from '../types/models';
import { categoryLabelKey } from '../utils/brainDump';
import { getTodayDayOfWeek } from '../utils/dateAndPriority';

export { DAY_FULL_KEYS, DAY_SHORT_KEYS };

interface PlansScreenProps {
  scheduleItems: ScheduleItem[];
  personalPlans: PersonalPlan[];
  onAddClass: (item: Omit<ScheduleItem, 'id'>) => Promise<void>;
  onUpdateClass: (item: ScheduleItem) => Promise<void>;
  onDeleteClass: (item: ScheduleItem) => Promise<void>;
  onAddPlan: (item: Omit<PersonalPlan, 'id'>) => Promise<void>;
  onAddPlansBatch: (items: Array<Omit<PersonalPlan, 'id'>>) => Promise<void>;
  onUpdatePlan: (item: PersonalPlan) => Promise<void>;
  onDeletePlan: (item: PersonalPlan) => Promise<void>;
  onUploadSchedule?: () => void;
  isRecognizingSchedule?: boolean;
  onWideLayoutChange?: (wide: boolean) => void;
  onShowSnackbar: (text: string, actionLabel?: string, onAction?: () => void) => void;
  onOpenSettings: () => void;
}

export function PlansScreen({
  scheduleItems,
  personalPlans,
  onAddClass,
  onUpdateClass,
  onDeleteClass,
  onAddPlan,
  onAddPlansBatch,
  onUpdatePlan,
  onDeletePlan,
  onUploadSchedule,
  isRecognizingSchedule = false,
  onWideLayoutChange,
  onShowSnackbar,
  onOpenSettings,
}: PlansScreenProps) {
  const { t } = useI18n();
  const [subTab, setSubTab] = useState<PlansSubTab>('SCHEDULE');
  const todayDayOfWeek = useMemo(() => getTodayDayOfWeek(), []);
  const [selectedDay, setSelectedDay] = useState<number>(todayDayOfWeek);
  const [isWeekView, setIsWeekView] = useState(false);

  const [classDialogOpen, setClassDialogOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<ScheduleItem | null>(null);
  const [classToDelete, setClassToDelete] = useState<ScheduleItem | null>(null);

  const [planDialogOpen, setPlanDialogOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<PersonalPlan | null>(null);
  const [defaultPlanCategory, setDefaultPlanCategory] = useState<PlanCategory>('OTHER');
  const [planToDelete, setPlanToDelete] = useState<PersonalPlan | null>(null);

  useEffect(() => {
    onWideLayoutChange?.(subTab === 'SCHEDULE' && isWeekView);
    return () => {
      onWideLayoutChange?.(false);
    };
  }, [subTab, isWeekView, onWideLayoutChange]);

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
        <ScheduleSection
          scheduleItems={scheduleItems}
          selectedDay={selectedDay}
          onSelectDay={setSelectedDay}
          onAddClass={() => {
            setEditingClass(null);
            setClassDialogOpen(true);
          }}
          onEditClass={(item) => {
            setEditingClass(item);
            setClassDialogOpen(true);
          }}
          onUploadSchedule={onUploadSchedule}
          isRecognizingSchedule={isRecognizingSchedule}
          isWeekView={isWeekView}
          onToggleWeekView={setIsWeekView}
        />
      ) : (
        <PersonalPlansSection
          personalPlans={personalPlans}
          onAddPlanWithCategory={(cat) => {
            setEditingPlan(null);
            setDefaultPlanCategory(cat);
            setPlanDialogOpen(true);
          }}
          onEditPlan={(plan) => {
            setEditingPlan(plan);
            setDefaultPlanCategory(normalizePlanCategory(plan.category));
            setPlanDialogOpen(true);
          }}
          onUpdatePlan={onUpdatePlan}
          onDeletePlan={(plan) => setPlanToDelete(plan)}
          onAddPlansBatch={onAddPlansBatch}
          onShowSnackbar={onShowSnackbar}
          onOpenSettings={onOpenSettings}
        />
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
          onRequestDelete={
            editingClass
              ? () => {
                  const target = editingClass;
                  setClassDialogOpen(false);
                  setEditingClass(null);
                  setClassToDelete(target);
                }
              : undefined
          }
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
            await onDeleteClass(target);
          }}
        />
      )}

      {planDialogOpen && (
        <AddEditPlanDialog
          initialItem={editingPlan}
          defaultCategory={defaultPlanCategory}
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
            await onDeletePlan(target);
          }}
        />
      )}
    </>
  );
}

function AddEditClassDialog({
  initialItem,
  defaultDay,
  onDismiss,
  onSave,
  onRequestDelete,
}: {
  initialItem: ScheduleItem | null;
  defaultDay: number;
  onDismiss: () => void;
  onSave: (item: Omit<ScheduleItem, 'id'>, existingId?: number) => Promise<void>;
  onRequestDelete?: () => void;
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

          {initialItem && onRequestDelete && (
            <button
              type="button"
              className="btn btn--danger-outline btn--full"
              style={{ marginTop: 4 }}
              onClick={onRequestDelete}
            >
              <Icon name="delete" size={18} />
              <span>{t('btn_delete')}</span>
            </button>
          )}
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
  defaultCategory,
  onDismiss,
  onSave,
}: {
  initialItem: PersonalPlan | null;
  defaultCategory: PlanCategory;
  onDismiss: () => void;
  onSave: (item: Omit<PersonalPlan, 'id'>, existingId?: number) => Promise<void>;
}) {
  const { t } = useI18n();
  const [title, setTitle] = useState(initialItem?.title ?? '');
  const [description, setDescription] = useState(initialItem?.description ?? '');
  const [date, setDate] = useState(initialItem?.date ?? '');
  const [category, setCategory] = useState<PlanCategory>(() =>
    normalizePlanCategory(initialItem?.category ?? defaultCategory)
  );
  const [urgency, setUrgency] = useState<PlanUrgency>(() =>
    normalizePlanUrgency(initialItem?.urgency ?? 'NORMAL')
  );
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
          category,
          urgency,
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
          <div className="col" style={{ gap: 6 }}>
            <span className="field-label">{t('plan_label_category')}</span>
            <div className="chip-scroll">
              {ALL_PLAN_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`chip ${category === cat ? 'selected' : ''}`}
                  onClick={() => setCategory(cat)}
                >
                  {t(categoryLabelKey(cat))}
                </button>
              ))}
            </div>
          </div>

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

          <div className="col" style={{ gap: 6 }}>
            <span className="field-label">{t('plan_urgency_label')}</span>
            <div className="chip-row">
              <button
                type="button"
                className={`chip ${urgency === 'NORMAL' ? 'selected' : ''}`}
                onClick={() => setUrgency('NORMAL')}
              >
                {t('plan_urgency_normal')}
              </button>
              <button
                type="button"
                className={`chip ${urgency === 'URGENT' ? 'selected' : ''}`}
                onClick={() => setUrgency('URGENT')}
              >
                {t('plan_urgency_urgent')}
              </button>
            </div>
          </div>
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
