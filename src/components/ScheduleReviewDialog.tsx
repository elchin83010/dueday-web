import { useState } from 'react';
import { useI18n } from '../i18n/I18nContext';
import { DAY_FULL_KEYS, DAY_SHORT_KEYS } from '../screens/PlansScreen';
import type { ScheduleItem } from '../types/models';
import { Icon } from './Icons';

interface ScheduleReviewItem extends Omit<ScheduleItem, 'id'> {
  localId: number;
}

interface ScheduleReviewDialogProps {
  initialItems: Array<Omit<ScheduleItem, 'id'>>;
  onDismiss: () => void;
  onConfirmSave: (items: Array<Omit<ScheduleItem, 'id'>>) => Promise<void>;
}

export function ScheduleReviewDialog({
  initialItems,
  onDismiss,
  onConfirmSave,
}: ScheduleReviewDialogProps) {
  const { t } = useI18n();
  const [items, setItems] = useState<ScheduleReviewItem[]>(() =>
    initialItems.map((item, idx) => ({ ...item, localId: idx + 1 }))
  );
  const [saving, setSaving] = useState(false);

  const updateItem = (localId: number, patch: Partial<Omit<ScheduleItem, 'id'>>) => {
    setItems((prev) =>
      prev.map((item) => (item.localId === localId ? { ...item, ...patch } : item))
    );
  };

  const removeItem = (localId: number) => {
    setItems((prev) => prev.filter((item) => item.localId !== localId));
  };

  const handleSave = async () => {
    const valid = items
      .filter((i) => i.subject.trim().length > 0)
      .map(({ localId: _localId, ...rest }) => ({
        dayOfWeek: rest.dayOfWeek,
        subject: rest.subject.trim(),
        time: rest.time.trim(),
        classroom: rest.classroom.trim(),
      }));
    if (valid.length === 0 || saving) return;
    setSaving(true);
    try {
      await onConfirmSave(valid);
    } finally {
      setSaving(false);
    }
  };

  const validCount = items.filter((i) => i.subject.trim().length > 0).length;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={onDismiss}>
      <div
        className="modal-card modal-card--wide"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 className="modal-title">{t('schedule_review_title', items.length)}</h2>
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
            {t('schedule_review_desc')}
          </p>

          {items.map((item) => (
            <div key={item.localId} className="syllabus-subitem">
              <div className="row-between">
                <span className="badge badge--primary">
                  {t(DAY_FULL_KEYS[item.dayOfWeek] ?? 'day_full_mon')}
                </span>
                <button
                  type="button"
                  className="icon-btn icon-btn--sm"
                  aria-label={t('cd_delete')}
                  onClick={() => removeItem(item.localId)}
                >
                  <Icon name="close" size={16} />
                </button>
              </div>

              <div className="day-grid">
                {DAY_SHORT_KEYS.map(({ day, key }) => (
                  <button
                    key={day}
                    type="button"
                    className={`day-chip ${item.dayOfWeek === day ? 'selected' : ''}`}
                    style={{ padding: '4px 2px', fontSize: 11.5 }}
                    onClick={() => updateItem(item.localId, { dayOfWeek: day })}
                  >
                    {t(key)}
                  </button>
                ))}
              </div>

              <input
                type="text"
                className="input"
                value={item.subject}
                placeholder={t('label_subject')}
                onChange={(e) => updateItem(item.localId, { subject: e.target.value })}
              />

              <div className="row">
                <input
                  type="text"
                  className="input"
                  style={{ flex: 1 }}
                  value={item.time}
                  placeholder={t('label_time_short')}
                  onChange={(e) => updateItem(item.localId, { time: e.target.value })}
                />
                <input
                  type="text"
                  className="input"
                  style={{ flex: 1 }}
                  value={item.classroom}
                  placeholder={t('label_classroom_short')}
                  onChange={(e) => updateItem(item.localId, { classroom: e.target.value })}
                />
              </div>
            </div>
          ))}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn--text" onClick={onDismiss}>
            {t('btn_cancel')}
          </button>
          <button
            type="button"
            className="btn btn--primary"
            disabled={validCount === 0 || saving}
            onClick={() => void handleSave()}
          >
            {saving ? <span className="spinner" /> : t('btn_save_schedule_count', validCount)}
          </button>
        </div>
      </div>
    </div>
  );
}
