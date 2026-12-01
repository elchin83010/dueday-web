import { useMemo, useRef, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  buildCardContentSignature,
  ExpandCollapseButton,
  useCardOverflow,
  useExpandableCardRegistry,
} from '../components/ExpandableText';
import { Icon } from '../components/Icons';
import { QuickLinksBlock } from '../components/QuickLinksBlock';
import { useI18n } from '../i18n/I18nContext';
import type { Deadline, PriorityLevel, QuickLink } from '../types/models';
import {
  buildSourceKey,
  formatDeadlineDate,
  formatUtcDdMmYyyy,
  getDaysRemainingNumber,
  getLocaleTag,
  isHighPriority,
  isValidHttpsUrl,
  openHttpsUrl,
  parseDeadlineForForm,
  parseUtcDateString,
  sortActiveDeadlines,
  sortArchivedDeadlines,
} from '../utils/dateAndPriority';
import type { MailCheckStatusState } from '../utils/settingsStorage';

interface DeadlinesScreenProps {
  deadlines: Deadline[];
  quickLinks: QuickLink[];
  mailCheckStatus: MailCheckStatusState;
  onAddDeadline: (item: Omit<Deadline, 'id'>) => Promise<void>;
  onUpdateDeadline: (item: Deadline) => Promise<void>;
  onCompleteDeadline: (item: Deadline) => Promise<void>;
  onRestoreDeadline: (item: Deadline) => Promise<void>;
  onDeleteDeadline: (item: Deadline) => Promise<void>;
  onAddQuickLink: (title: string, url: string) => Promise<void>;
  onUpdateQuickLink: (link: QuickLink) => Promise<void>;
  onDeleteQuickLink: (id: number) => Promise<void>;
  onCheckGmail?: () => void;
  onImportFromEmail?: () => void;
  onUploadSyllabus?: () => void;
  onShowMessage: (text: string) => void;
}

export function DeadlinesScreen({
  deadlines,
  quickLinks,
  mailCheckStatus,
  onAddDeadline,
  onUpdateDeadline,
  onCompleteDeadline,
  onRestoreDeadline,
  onDeleteDeadline,
  onAddQuickLink,
  onUpdateQuickLink,
  onDeleteQuickLink,
  onCheckGmail,
  onImportFromEmail,
  onUploadSyllabus,
  onShowMessage,
}: DeadlinesScreenProps) {
  const { language, t } = useI18n();
  const [sortAscending, setSortAscending] = useState(true);
  const [showArchive, setShowArchive] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingDeadline, setEditingDeadline] = useState<Deadline | null>(null);
  const [deadlineToDelete, setDeadlineToDelete] = useState<Deadline | null>(null);
  const expandable = useExpandableCardRegistry();

  const activeItems = useMemo(
    () => sortActiveDeadlines(deadlines.filter((d) => !d.isCompleted), sortAscending),
    [deadlines, sortAscending]
  );

  const archivedItems = useMemo(
    () => sortArchivedDeadlines(deadlines.filter((d) => d.isCompleted)),
    [deadlines]
  );

  const { overdueItems, upcomingItems } = useMemo(() => {
    const overdue: Deadline[] = [];
    const upcoming: Deadline[] = [];
    for (const item of activeItems) {
      const diff = getDaysRemainingNumber(item.dateMillis, item.date);
      if (diff !== 999 && diff < 0) {
        overdue.push(item);
      } else {
        upcoming.push(item);
      }
    }
    return { overdueItems: overdue, upcomingItems: upcoming };
  }, [activeItems]);

  const handleOpenLink = (url: string) => {
    if (!openHttpsUrl(url)) {
      onShowMessage(t('error_invalid_link'));
    }
  };

  const formattedLastCheck = useMemo(() => {
    if (!mailCheckStatus.lastSuccessAt) return '';
    return new Intl.DateTimeFormat(getLocaleTag(language), {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(mailCheckStatus.lastSuccessAt));
  }, [mailCheckStatus.lastSuccessAt, language]);

  return (
    <div className="page-container" style={{ paddingBottom: showArchive ? 32 : 176 }}>
      <QuickLinksBlock
        links={quickLinks}
        onAdd={onAddQuickLink}
        onUpdate={onUpdateQuickLink}
        onDelete={onDeleteQuickLink}
        onInvalidUrl={() => onShowMessage(t('error_invalid_link'))}
      />

      {/* MailCheckStatusCard (Android parity) + compact Web "From email" trigger */}
      <section className="card mail-status-card col" style={{ gap: 8 }}>
        <div className="row-between" style={{ gap: 8 }}>
          <div className="row flex-1" style={{ gap: 6, minWidth: 0 }}>
            <Icon name="schedule" size={16} style={{ color: 'var(--on-surface-variant)' }} />
            <span className="text-xs text-muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {formattedLastCheck
                ? t('mail_status_last_checked', formattedLastCheck)
                : t('mail_status_never_checked')}
            </span>
          </div>
          {onImportFromEmail && !showArchive && (
            <button
              type="button"
              className="btn btn--tonal btn--sm"
              onClick={onImportFromEmail}
            >
              <Icon name="edit_note" size={16} />
              <span>{t('btn_from_email')}</span>
            </button>
          )}
        </div>

        {mailCheckStatus.lastErrorMessage && (
          <div className="status-banner status-banner--error row-between" style={{ gap: 8 }}>
            <span className="flex-1" style={{ wordBreak: 'break-word' }}>
              {mailCheckStatus.lastErrorMessage}
            </span>
            {onCheckGmail && (
              <button
                type="button"
                className="btn btn--text btn--sm"
                style={{ color: 'var(--on-error-container)', fontWeight: 700 }}
                onClick={onCheckGmail}
              >
                {t('btn_retry')}
              </button>
            )}
          </div>
        )}
      </section>

      {/* Active / Archive & Sort chips (wrapping FlowRow parity with Android) */}
      <div className="chip-row">
        <button
          type="button"
          className={`chip ${!showArchive ? 'selected' : ''}`}
          onClick={() => setShowArchive(false)}
        >
          {t('filter_active_deadlines', activeItems.length)}
        </button>

        <button
          type="button"
          className={`chip ${showArchive ? 'selected' : ''}`}
          onClick={() => setShowArchive(true)}
        >
          <Icon name="archive" size={16} />
          {t('filter_archive_deadlines', archivedItems.length)}
        </button>

        {!showArchive && (
          <button
            type="button"
            className="chip selected"
            onClick={() => setSortAscending((v) => !v)}
          >
            {t(sortAscending ? 'sort_date_asc' : 'sort_date_desc')}
          </button>
        )}
      </div>

      {/* Archive view */}
      {showArchive ? (
        archivedItems.length === 0 ? (
          <div className="empty-state">
            <Icon name="archive" size={48} style={{ color: 'var(--outline)' }} />
            <span>{t('archive_empty')}</span>
          </div>
        ) : (
          <div className="cards-grid">
            {archivedItems.map((item) => {
              const cardKey = `archive_${item.id}`;
              const sig = buildCardContentSignature(item.goal, item.whatToSubmit);
              return (
                <ArchivedDeadlineCard
                  key={cardKey}
                  item={item}
                  isExpanded={expandable.isExpanded(cardKey, sig)}
                  onToggleExpand={() => expandable.toggle(cardKey, sig)}
                  onEdit={() => {
                    setEditingDeadline(item);
                    setSheetOpen(true);
                  }}
                  onRestore={() => void onRestoreDeadline(item)}
                  onDelete={() => setDeadlineToDelete(item)}
                  onOpenLink={handleOpenLink}
                />
              );
            })}
          </div>
        )
      ) : activeItems.length === 0 ? (
        <div className="empty-state">
          <Icon name="check" size={48} style={{ color: 'var(--outline)' }} />
          <span>{t('deadlines_empty')}</span>
        </div>
      ) : (
        <div className="col" style={{ gap: 10 }}>
          {overdueItems.length > 0 && (
            <>
              <div className="section-label section-label--danger">
                {t('section_overdue', overdueItems.length)}
              </div>
              <div className="cards-grid">
                {overdueItems.map((item) => {
                  const cardKey = `deadline_${item.id}`;
                  const sig = buildCardContentSignature(item.goal, item.whatToSubmit);
                  return (
                    <ActiveDeadlineCard
                      key={cardKey}
                      item={item}
                      isOverdue
                      isExpanded={expandable.isExpanded(cardKey, sig)}
                      onToggleExpand={() => expandable.toggle(cardKey, sig)}
                      onEdit={() => {
                        setEditingDeadline(item);
                        setSheetOpen(true);
                      }}
                      onComplete={() => void onCompleteDeadline(item)}
                      onOpenLink={handleOpenLink}
                    />
                  );
                })}
              </div>
            </>
          )}

          {overdueItems.length > 0 && upcomingItems.length > 0 && (
            <div className="section-label section-label--accent" style={{ marginTop: 4 }}>
              {t('section_upcoming', upcomingItems.length)}
            </div>
          )}

          <div className="cards-grid">
            {upcomingItems.map((item) => {
              const cardKey = `deadline_${item.id}`;
              const sig = buildCardContentSignature(item.goal, item.whatToSubmit);
              return (
                <ActiveDeadlineCard
                  key={cardKey}
                  item={item}
                  isOverdue={false}
                  isExpanded={expandable.isExpanded(cardKey, sig)}
                  onToggleExpand={() => expandable.toggle(cardKey, sig)}
                  onEdit={() => {
                    setEditingDeadline(item);
                    setSheetOpen(true);
                  }}
                  onComplete={() => void onCompleteDeadline(item)}
                  onOpenLink={handleOpenLink}
                />
              );
            })}
          </div>
        </div>
      )}

      {/* Android dual FAB stack: Small Upload Syllabus + Primary Add Deadline */}
      {!showArchive && (
        <div className="fab-stack">
          {onUploadSyllabus && (
            <button
              type="button"
              className="fab fab--small"
              aria-label={t('btn_upload_syllabus')}
              title={t('btn_upload_syllabus')}
              onClick={onUploadSyllabus}
            >
              <Icon name="upload_file" size={20} />
            </button>
          )}
          <button
            type="button"
            className="fab fab--primary"
            aria-label={t('cd_add_deadline')}
            title={t('cd_add_deadline')}
            onClick={() => {
              setEditingDeadline(null);
              setSheetOpen(true);
            }}
          >
            <Icon name="add_task" size={24} />
          </button>
        </div>
      )}

      {/* Add / Edit Deadline Sheet */}
      {sheetOpen && (
        <AddEditDeadlineModal
          initialDeadline={editingDeadline}
          onDismiss={() => {
            setSheetOpen(false);
            setEditingDeadline(null);
          }}
          onSave={async (saved) => {
            if (editingDeadline) {
              await onUpdateDeadline({ ...saved, id: editingDeadline.id });
            } else {
              await onAddDeadline(saved);
            }
            setSheetOpen(false);
            setEditingDeadline(null);
          }}
        />
      )}

      {/* Permanent delete confirmation (from Archive) */}
      {deadlineToDelete && (
        <ConfirmDialog
          title={t('dialog_delete_deadline_title')}
          message={t('dialog_delete_deadline_message', deadlineToDelete.goal)}
          onCancel={() => setDeadlineToDelete(null)}
          onConfirm={async () => {
            const target = deadlineToDelete;
            setDeadlineToDelete(null);
            await onDeleteDeadline(target);
          }}
        />
      )}
    </div>
  );
}

interface ActiveDeadlineCardProps {
  item: Deadline;
  isOverdue: boolean;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onEdit: () => void;
  onComplete: () => void;
  onOpenLink: (url: string) => void;
}

function ActiveDeadlineCard({
  item,
  isOverdue,
  isExpanded,
  onToggleExpand,
  onEdit,
  onComplete,
  onOpenLink,
}: ActiveDeadlineCardProps) {
  const { language, t, formatDaysRemainingText } = useI18n();
  const diffDays = getDaysRemainingNumber(item.dateMillis, item.date);
  const remainingText = formatDaysRemainingText(diffDays);
  const formattedDate = formatDeadlineDate(
    item.date,
    item.dateMillis,
    language,
    t('date_unannounced')
  );
  const isUrgent = isOverdue || (diffDays >= 0 && diffDays <= 2);
  const isHigh = isHighPriority(item.priority);
  const stripeColor = isOverdue ? 'var(--error)' : isHigh ? 'var(--priority-high)' : 'var(--priority-medium)';
  const priorityLabel = t(isHigh ? 'priority_high' : 'priority_medium');

  const { containerRef, hasOverflow } = useCardOverflow(
    `${item.goal}|${item.whatToSubmit}`,
    isExpanded
  );

  // Touch swipe-to-complete (parity with Android SwipeToDismissBox)
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const [swipeOffset, setSwipeOffset] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);

  const handleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (!touch) return;
    swipeStartRef.current = { x: touch.clientX, y: touch.clientY };
    setIsSwiping(false);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    const start = swipeStartRef.current;
    const touch = e.touches[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (!isSwiping && Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      setIsSwiping(true);
    }
    if (isSwiping || (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.4)) {
      const clamped = Math.max(-110, Math.min(110, dx));
      setSwipeOffset(clamped);
    }
  };

  const handleTouchEnd = () => {
    const shouldComplete = Math.abs(swipeOffset) >= 72;
    swipeStartRef.current = null;
    setIsSwiping(false);
    setSwipeOffset(0);
    if (shouldComplete) {
      onComplete();
    }
  };

  return (
    <div className="swipe-complete-wrap">
      {Math.abs(swipeOffset) > 8 && (
        <div
          className="swipe-complete-bg"
          style={{
            justifyContent: swipeOffset > 0 ? 'flex-start' : 'flex-end',
          }}
        >
          <Icon name="check" size={22} />
        </div>
      )}
      <article
        ref={containerRef}
        className={`card card--interactive deadline-card ${isUrgent ? 'card--urgent' : ''}`}
        style={
          {
            '--stripe-color': stripeColor,
            transform: swipeOffset ? `translateX(${swipeOffset}px)` : undefined,
            transition: isSwiping ? 'none' : 'transform 0.18s ease',
          } as React.CSSProperties
        }
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onClick={() => {
          if (Math.abs(swipeOffset) < 6) onEdit();
        }}
      >
      <div className="row-between" style={{ alignItems: 'flex-start' }}>
        <div className="deadline-badges">
          <span
            className="deadline-date"
            style={{ color: isOverdue ? 'var(--error)' : 'var(--accent)' }}
          >
            {formattedDate}
          </span>
          {remainingText && (
            <span
              className={`badge ${
                isOverdue ? 'badge--danger' : isUrgent ? 'badge--amber' : 'badge--secondary'
              }`}
            >
              {remainingText}
            </span>
          )}
          <span className={`badge ${isHigh ? 'badge--amber' : 'badge--secondary'}`}>
            {priorityLabel}
          </span>
        </div>

        <div className="row" style={{ gap: 6, flexShrink: 0 }}>
          <button
            type="button"
            className="icon-btn icon-btn--sm icon-btn--tonal"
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
            className="icon-btn icon-btn--sm icon-btn--tonal"
            aria-label={t('cd_mark_completed')}
            onClick={(e) => {
              e.stopPropagation();
              onComplete();
            }}
          >
            <Icon name="check" size={18} />
          </button>
        </div>
      </div>

      <h3
        className={`deadline-title ${isExpanded ? '' : 'line-clamp-2'}`}
        data-clamp="true"
      >
        {item.goal}
      </h3>

      {item.whatToSubmit.trim() && (
        <p
          className={`deadline-subtitle ${isExpanded ? '' : 'line-clamp-2'}`}
          data-clamp="true"
        >
          {t('what_to_submit_prefix', item.whatToSubmit)}
        </p>
      )}

      {(item.link.trim() || hasOverflow) && (
        <div className="row-between" style={{ marginTop: 8 }}>
          <div>
            {item.link.trim() && (
              <button
                type="button"
                className="btn btn--tonal btn--sm"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenLink(item.link);
                }}
              >
                <Icon name="link" size={14} />
                {t('btn_open_assignment')}
              </button>
            )}
          </div>
          {hasOverflow && (
            <ExpandCollapseButton isExpanded={isExpanded} onToggle={onToggleExpand} />
          )}
        </div>
      )}
      </article>
    </div>
  );
}

interface ArchivedDeadlineCardProps {
  item: Deadline;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onEdit: () => void;
  onRestore: () => void;
  onDelete: () => void;
  onOpenLink: (url: string) => void;
}

function ArchivedDeadlineCard({
  item,
  isExpanded,
  onToggleExpand,
  onEdit,
  onRestore,
  onDelete,
  onOpenLink,
}: ArchivedDeadlineCardProps) {
  const { language, t } = useI18n();
  const isHigh = isHighPriority(item.priority);
  const stripeColor = isHigh ? 'var(--priority-high)' : 'var(--priority-medium)';
  const priorityLabel = t(isHigh ? 'priority_high' : 'priority_medium');
  const formattedDate = formatDeadlineDate(
    item.date,
    item.dateMillis,
    language,
    t('date_unannounced')
  );

  const { containerRef, hasOverflow } = useCardOverflow(
    `${item.goal}|${item.whatToSubmit}`,
    isExpanded
  );

  return (
    <article
      ref={containerRef}
      className="card card--muted card--interactive deadline-card"
      style={{ '--stripe-color': stripeColor } as React.CSSProperties}
      onClick={onEdit}
    >
      <div className="row-between" style={{ alignItems: 'flex-start' }}>
        <div className="deadline-badges">
          <span className="deadline-date text-muted">{formattedDate}</span>
          <span className="badge badge--secondary">{t('deadline_completed_badge')}</span>
          <span className={`badge ${isHigh ? 'badge--amber' : 'badge--secondary'}`}>
            {priorityLabel}
          </span>
        </div>

        <div className="row" style={{ gap: 4, flexShrink: 0 }}>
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

      <h3
        className={`deadline-title text-muted ${isExpanded ? '' : 'line-clamp-2'}`}
        data-clamp="true"
      >
        {item.goal}
      </h3>

      {item.whatToSubmit.trim() && (
        <p
          className={`deadline-subtitle ${isExpanded ? '' : 'line-clamp-2'}`}
          data-clamp="true"
        >
          {t('what_to_submit_prefix', item.whatToSubmit)}
        </p>
      )}

      <div className="row-between" style={{ marginTop: 8 }}>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn--tonal btn--sm"
            onClick={(e) => {
              e.stopPropagation();
              onRestore();
            }}
          >
            {t('btn_restore')}
          </button>
          {item.link.trim() && (
            <button
              type="button"
              className="btn btn--outlined btn--sm"
              onClick={(e) => {
                e.stopPropagation();
                onOpenLink(item.link);
              }}
            >
              {t('btn_open_assignment')}
            </button>
          )}
        </div>
        {hasOverflow && (
          <ExpandCollapseButton isExpanded={isExpanded} onToggle={onToggleExpand} />
        )}
      </div>
    </article>
  );
}

interface AddEditDeadlineModalProps {
  initialDeadline: Deadline | null;
  onDismiss: () => void;
  onSave: (deadline: Omit<Deadline, 'id'>) => Promise<void>;
}

function AddEditDeadlineModal({
  initialDeadline,
  onDismiss,
  onSave,
}: AddEditDeadlineModalProps) {
  const { t } = useI18n();
  const parsed = useMemo(() => parseDeadlineForForm(initialDeadline), [initialDeadline]);

  const [goal, setGoal] = useState(initialDeadline?.goal ?? '');
  const [whatToSubmit, setWhatToSubmit] = useState(initialDeadline?.whatToSubmit ?? '');
  const [isoDate, setIsoDate] = useState(parsed.isoDate);
  const [time, setTime] = useState(parsed.time);
  const [link, setLink] = useState(initialDeadline?.link ?? '');
  const [priority, setPriority] = useState<PriorityLevel>(
    initialDeadline && isHighPriority(initialDeadline.priority) ? 'HIGH' : 'MEDIUM'
  );
  const [saving, setSaving] = useState(false);

  const trimmedLink = link.trim();
  const isLinkValid = trimmedLink === '' || isValidHttpsUrl(trimmedLink);
  const canSave =
    goal.trim().length > 0 &&
    whatToSubmit.trim().length > 0 &&
    (isoDate.trim().length > 0 || initialDeadline !== null) &&
    isLinkValid;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave || saving) return;
    setSaving(true);
    try {
      const dateMillis = isoDate ? parseUtcDateString(isoDate) : parsed.dateMillis;
      const datePart = dateMillis > 0 ? formatUtcDdMmYyyy(dateMillis) : parsed.ddMmYyyy;
      const formattedDate =
        datePart && time.trim() ? `${datePart}, ${time.trim()}` : datePart;

      const preservedSourceKey = initialDeadline
        ? initialDeadline.sourceKey.trim() ||
          buildSourceKey(initialDeadline.goal, initialDeadline.date)
        : '';

      await onSave({
        goal: goal.trim(),
        whatToSubmit: whatToSubmit.trim(),
        priority,
        date: formattedDate,
        dateMillis,
        link: trimmedLink,
        isCompleted: initialDeadline?.isCompleted ?? false,
        completedAt: initialDeadline?.completedAt ?? 0,
        sourceKey: preservedSourceKey,
        sourceEmailId: initialDeadline?.sourceEmailId ?? '',
        sourceType: initialDeadline?.sourceType ?? 'MANUAL',
        isUserEdited: initialDeadline !== null,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-backdrop modal-backdrop--sheet"
      role="dialog"
      aria-modal="true"
      onClick={onDismiss}
    >
      <form
        className="modal-card modal-card--sheet"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="modal-header">
          <h2 className="modal-title">
            {t(initialDeadline ? 'sheet_edit_deadline' : 'sheet_new_deadline')}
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
            <span className="field-label">{t('label_goal_required')}</span>
            <input
              type="text"
              className="input"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder={t('placeholder_goal')}
              autoFocus
            />
          </label>

          <label className="field">
            <span className="field-label">{t('label_what_to_submit_required')}</span>
            <div className="input-with-icon">
              <span className="input-with-icon__icon">
                <Icon name="edit_note" size={18} />
              </span>
              <input
                type="text"
                className="input"
                value={whatToSubmit}
                onChange={(e) => setWhatToSubmit(e.target.value)}
                placeholder={t('placeholder_what_to_submit')}
              />
            </div>
          </label>

          <div className="row" style={{ alignItems: 'flex-start' }}>
            <label className="field" style={{ flex: 1.25 }}>
              <span className="field-label">{t('label_deadline_date_required')}</span>
              <input
                type="date"
                className="input"
                value={isoDate}
                onChange={(e) => setIsoDate(e.target.value)}
              />
            </label>

            <div className="field" style={{ flex: 1 }}>
              <span className="field-label">{t('label_deadline_time_optional')}</span>
              <div className="row" style={{ gap: 4 }}>
                <input
                  type="time"
                  className="input"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                />
                {time && (
                  <button
                    type="button"
                    className="icon-btn icon-btn--sm"
                    aria-label={t('cd_clear_time')}
                    onClick={() => setTime('')}
                  >
                    <Icon name="close" size={16} />
                  </button>
                )}
              </div>
            </div>
          </div>

          <label className="field">
            <span className="field-label">{t('label_assignment_link_optional')}</span>
            <div className="input-with-icon">
              <span className="input-with-icon__icon">
                <Icon name="link" size={18} />
              </span>
              <input
                type="url"
                className={`input ${!isLinkValid ? 'error' : ''}`}
                value={link}
                onChange={(e) => setLink(e.target.value)}
                placeholder={t('placeholder_link')}
              />
            </div>
            {!isLinkValid && <span className="field-error">{t('error_https_only')}</span>}
          </label>

          <div className="row" style={{ flexWrap: 'wrap', paddingTop: 2 }}>
            <span className="text-sm" style={{ fontWeight: 550 }}>
              {t('label_priority')}
            </span>
            <button
              type="button"
              className={`chip ${priority === 'HIGH' ? 'selected-danger' : ''}`}
              onClick={() => setPriority('HIGH')}
            >
              {t('priority_high')}
            </button>
            <button
              type="button"
              className={`chip ${priority === 'MEDIUM' ? 'selected' : ''}`}
              onClick={() => setPriority('MEDIUM')}
            >
              {t('priority_medium')}
            </button>
          </div>
        </div>

        <div className="modal-footer">
          <button
            type="submit"
            className="btn btn--primary btn--full"
            disabled={!canSave || saving}
          >
            {t(initialDeadline ? 'btn_save' : 'btn_add')}
          </button>
        </div>
      </form>
    </div>
  );
}
