import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18nContext';
import type { TranslationKey } from '../i18n/translations';
import { useTheme } from '../theme/ThemeContext';
import type { ScheduleItem } from '../types/models';
import {
  buildCurrentWeekDays,
  buildDayTimelineEntries,
  buildWeekGridDayLayout,
  computeWeekGridInitialScrollOffset,
  computeWeekHourBounds,
  courseColorStyle,
  formatBreakDuration,
  formatMinutes,
  formatStartsIn,
  type DayTimelineEntry,
  type ScheduleSlotItem,
  type WeekDayInfo,
} from '../utils/scheduleTimeline';
import { Icon } from './Icons';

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

interface ScheduleSectionProps {
  scheduleItems: ScheduleItem[];
  selectedDay: number;
  onSelectDay: (day: number) => void;
  onAddClass: () => void;
  onEditClass: (item: ScheduleItem) => void;
  onUploadSchedule?: () => void;
  isRecognizingSchedule?: boolean;
  isWeekView: boolean;
  onToggleWeekView: (week: boolean) => void;
}

export function ScheduleSection({
  scheduleItems,
  selectedDay,
  onSelectDay,
  onAddClass,
  onEditClass,
  onUploadSchedule,
  isRecognizingSchedule = false,
  isWeekView,
  onToggleWeekView,
}: ScheduleSectionProps) {
  const { t } = useI18n();
  const { resolvedTheme } = useTheme();
  const darkTheme = resolvedTheme === 'dark';

  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const addMenuRef = useRef<HTMLDivElement | null>(null);

  const [nowMinutes, setNowMinutes] = useState(() => {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  });
  const [weekDays, setWeekDays] = useState<WeekDayInfo[]>(() => buildCurrentWeekDays());
  const [weekGridDays, setWeekGridDays] = useState<WeekDayInfo[]>(() =>
    buildCurrentWeekDays(new Date(), true)
  );

  // Touch swipe tracking with drag feedback & slide direction (Android HorizontalPager parity)
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const [swipeDragX, setSwipeDragX] = useState(0);
  const [slideDir, setSlideDir] = useState<'left' | 'right' | null>(null);
  const prevDayRef = useRef(selectedDay);

  useEffect(() => {
    if (prevDayRef.current !== selectedDay) {
      setSlideDir(selectedDay > prevDayRef.current ? 'left' : 'right');
      prevDayRef.current = selectedDay;
    }
  }, [selectedDay]);

  // Live refresh every 30s
  useEffect(() => {
    const interval = window.setInterval(() => {
      const now = new Date();
      setNowMinutes(now.getHours() * 60 + now.getMinutes());
      setWeekDays(buildCurrentWeekDays(now, false));
      setWeekGridDays(buildCurrentWeekDays(now, true));
    }, 30_000);
    return () => window.clearInterval(interval);
  }, []);

  // Close add dropdown on outside click / Escape
  useEffect(() => {
    if (!addMenuOpen) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (addMenuRef.current && !addMenuRef.current.contains(e.target as Node)) {
        setAddMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAddMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [addMenuOpen]);

  const itemsByDay = useMemo(() => {
    const map = new Map<number, ScheduleItem[]>();
    for (const item of scheduleItems) {
      const list = map.get(item.dayOfWeek) ?? [];
      list.push(item);
      map.set(item.dayOfWeek, list);
    }
    return map;
  }, [scheduleItems]);

  const selectedDayInfo = weekDays[selectedDay - 1] ?? weekDays[0];
  const selectedDayItems = useMemo(
    () => itemsByDay.get(selectedDay) ?? [],
    [itemsByDay, selectedDay]
  );

  const timelineEntries = useMemo(
    () => buildDayTimelineEntries(selectedDayItems, selectedDayInfo?.isToday ?? false, nowMinutes),
    [selectedDayItems, selectedDayInfo, nowMinutes]
  );

  const handleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
    setSwipeDragX(0);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    const touch = e.touches[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.25) {
      const resist = (dx < 0 && selectedDay === 7) || (dx > 0 && selectedDay === 1) ? 0.25 : 0.65;
      setSwipeDragX(Math.max(-90, Math.min(90, dx * resist)));
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    setSwipeDragX(0);
    if (!start) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) >= 52 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      if (dx < 0 && selectedDay < 7) {
        onSelectDay(selectedDay + 1);
      } else if (dx > 0 && selectedDay > 1) {
        onSelectDay(selectedDay - 1);
      }
    }
  };

  return (
    <div className="page-container schedule-page" style={{ gap: 10 }}>
      {/* Top controls: Day / Week segmented toggle + single "+" menu button */}
      <div className="row" style={{ gap: 12 }}>
        <div className="segmented-control" role="tablist" style={{ flex: 1 }}>
          <button
            type="button"
            role="tab"
            aria-selected={!isWeekView}
            className={`segmented-btn ${!isWeekView ? 'active' : ''}`}
            onClick={() => onToggleWeekView(false)}
          >
            {!isWeekView && <Icon name="check" size={16} />}
            <span>{t('schedule_view_day')}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isWeekView}
            className={`segmented-btn ${isWeekView ? 'active' : ''}`}
            onClick={() => onToggleWeekView(true)}
          >
            {isWeekView && <Icon name="check" size={16} />}
            <span>{t('schedule_view_week')}</span>
          </button>
        </div>

        <div className="dropdown-anchor" ref={addMenuRef}>
          <button
            type="button"
            className="btn btn--primary schedule-add-btn"
            disabled={isRecognizingSchedule}
            aria-label={t('cd_add_or_upload_schedule')}
            aria-haspopup="menu"
            aria-expanded={addMenuOpen}
            onClick={() => {
              if (!onUploadSchedule) {
                onAddClass();
              } else {
                setAddMenuOpen((v) => !v);
              }
            }}
          >
            {isRecognizingSchedule ? (
              <span className="spinner" />
            ) : (
              <Icon name="add" size={24} />
            )}
          </button>

          {addMenuOpen && (
            <div className="dropdown-menu" role="menu">
              <button
                type="button"
                role="menuitem"
                className="dropdown-item"
                onClick={() => {
                  setAddMenuOpen(false);
                  onAddClass();
                }}
              >
                <Icon name="add_task" size={18} />
                <span>{t('btn_add_class')}</span>
              </button>
              {onUploadSchedule && (
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  onClick={() => {
                    setAddMenuOpen(false);
                    onUploadSchedule();
                  }}
                >
                  <Icon name="upload_file" size={18} />
                  <span>{t('btn_upload')}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {!isWeekView ? (
        <div className="col" style={{ gap: 10, flex: 1 }}>
          {/* Compact week strip with dates, today marker, selected accent, and class count dots */}
          <div className="week-strip" role="tablist" aria-label={t('label_day_of_week')}>
            {weekDays.map((dayInfo) => {
              const isSelected = selectedDay === dayInfo.dayOfWeek;
              const dayCount = itemsByDay.get(dayInfo.dayOfWeek)?.length ?? 0;
              const dotCount = Math.min(dayCount, 5);
              const shortKey = DAY_SHORT_KEYS[dayInfo.dayOfWeek - 1]?.key ?? 'day_short_mon';
              return (
                <button
                  key={dayInfo.dayOfWeek}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  className={`week-strip-cell ${isSelected ? 'selected' : ''} ${dayInfo.isToday ? 'today' : ''}`}
                  onClick={() => onSelectDay(dayInfo.dayOfWeek)}
                >
                  <span className="week-strip-dow">{t(shortKey)}</span>
                  <span className="week-strip-dom">{dayInfo.dayOfMonth}</span>
                  <span className="week-strip-dots" aria-hidden="true">
                    {Array.from({ length: dotCount }).map((_, idx) => (
                      <span key={idx} className="week-strip-dot" />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>

          <div
            key={`day_pane_${selectedDay}`}
            className={`col ${slideDir === 'left' ? 'day-slide-left' : slideDir === 'right' ? 'day-slide-right' : ''}`}
            style={{
              gap: 10,
              flex: 1,
              transform: swipeDragX ? `translateX(${swipeDragX}px)` : undefined,
              transition: swipeDragX ? 'none' : 'transform 0.16s ease',
            }}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={() => {
              touchStartRef.current = null;
              setSwipeDragX(0);
            }}
          >
            <h2 className="section-heading text-muted" style={{ marginTop: 2, fontSize: 14, fontWeight: 500 }}>
              {t(DAY_FULL_KEYS[selectedDay] ?? 'day_full_mon')} ({selectedDayItems.length})
            </h2>

          {timelineEntries.length === 0 ? (
            <div className="empty-state" style={{ paddingBlock: 40 }}>
              <ScheduleEmptyIllustration />
              <span style={{ fontSize: 16, fontWeight: 550 }}>{t('schedule_empty')}</span>
            </div>
          ) : (
            <div className="timeline-list">
              {timelineEntries.map((entry, idx) => {
                const isFirst = idx === 0;
                const isLast = idx === timelineEntries.length - 1;
                if (entry.kind === 'BREAK_GAP') {
                  return (
                    <TimelineBreakRow
                      key={`brk_${selectedDay}_${idx}`}
                      durationMinutes={entry.durationMinutes}
                    />
                  );
                }
                return (
                  <TimelineClassGroupRow
                    key={`grp_${selectedDay}_${entry.items[0]?.item.id ?? idx}`}
                    group={entry}
                    isFirst={isFirst}
                    isLast={isLast}
                    darkTheme={darkTheme}
                    onEditClass={onEditClass}
                  />
                );
              })}
            </div>
          )}
          </div>
        </div>
      ) : (
        <WeekScheduleGrid
          weekDays={weekGridDays}
          itemsByDay={itemsByDay}
          allScheduleItems={scheduleItems}
          nowMinutes={nowMinutes}
          darkTheme={darkTheme}
          onEditClass={onEditClass}
        />
      )}
    </div>
  );
}

function ScheduleEmptyIllustration() {
  return (
    <svg
      viewBox="0 0 140 112"
      width="164"
      height="132"
      aria-hidden="true"
      style={{ display: 'block' }}
    >
      <path
        fill="var(--accent)"
        fillOpacity="0.12"
        d="M24,62c0,-24 20,-42 46,-42c26,0 46,18 46,42c0,20 -16,34 -46,34c-30,0 -46,-14 -46,-34z"
      />
      <path
        fill="var(--surface)"
        stroke="var(--on-surface-variant)"
        strokeOpacity="0.55"
        strokeWidth="2"
        d="M34,30h72a8,8 0 0 1 8,8v50a8,8 0 0 1 -8,8H34a8,8 0 0 1 -8,-8V38a8,8 0 0 1 8,-8z"
      />
      <path
        fill="var(--accent)"
        d="M34,30h72a8,8 0 0 1 8,8v10H26V38a8,8 0 0 1 8,-8z"
      />
      <path
        fill="var(--surface)"
        d="M48,22a3,3 0 0 1 3,3v10a3,3 0 0 1 -6,0V25a3,3 0 0 1 3,-3zM92,22a3,3 0 0 1 3,3v10a3,3 0 0 1 -6,0V25a3,3 0 0 1 3,-3z"
      />
      <path
        stroke="var(--accent)"
        strokeWidth="2"
        strokeLinecap="round"
        d="M48,23v11M92,23v11"
      />
      <path
        fill="var(--outline-variant)"
        d="M38,58h14v8H38zM63,58h14v8H63zM88,58h14v8H88zM38,73h14v8H38zM63,73h14v8H63z"
      />
      <circle cx="92" cy="86" r="14" fill="var(--accent)" />
      <path
        fill="none"
        stroke="var(--accent-on)"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M86,86l4,4l8,-8"
      />
    </svg>
  );
}

function TimelineBreakRow({ durationMinutes }: { durationMinutes: number }) {
  const { t } = useI18n();
  const label = formatBreakDuration(t, durationMinutes);
  return (
    <div className="timeline-row timeline-row--break">
      <div className="timeline-time-col" />
      <div className="timeline-rail-col">
        <span className="timeline-rail-line timeline-rail-line--full" />
      </div>
      <div className="timeline-content-col" style={{ paddingBlock: 4 }}>
        <span className="timeline-break-pill">{label}</span>
      </div>
    </div>
  );
}

function TimelineClassGroupRow({
  group,
  isFirst,
  isLast,
  darkTheme,
  onEditClass,
}: {
  group: Extract<DayTimelineEntry, { kind: 'CLASS_GROUP' }>;
  isFirst: boolean;
  isLast: boolean;
  darkTheme: boolean;
  onEditClass: (item: ScheduleItem) => void;
}) {
  const { t } = useI18n();
  const anyCurrent = group.items.some((s) => s.isCurrent);
  const firstStyle = courseColorStyle(group.items[0]?.item.subject ?? '', darkTheme);
  const dotColor = anyCurrent ? 'var(--accent)' : firstStyle.accent;

  return (
    <div className="timeline-row">
      <div className="timeline-time-col">
        {group.startMinutes !== null && group.endMinutes !== null ? (
          <>
            <span
              className="timeline-time-start"
              style={{ color: anyCurrent ? 'var(--accent)' : 'var(--on-surface)' }}
            >
              {formatMinutes(group.startMinutes)}
            </span>
            <span className="timeline-time-end">{formatMinutes(group.endMinutes)}</span>
          </>
        ) : (
          <span className="timeline-time-end">{t('schedule_untimed_label')}</span>
        )}
      </div>

      <div className="timeline-rail-col">
        {!isFirst && <span className="timeline-rail-line timeline-rail-line--top" />}
        {!isLast && <span className="timeline-rail-line timeline-rail-line--bottom" />}
        {anyCurrent && (
          <span
            className="timeline-dot-halo"
            style={{ background: dotColor }}
          />
        )}
        <span className="timeline-dot" style={{ background: dotColor }} />
      </div>

      <div className="timeline-content-col">
        {group.items.length > 1 && (
          <span className="timeline-overlap-badge">{t('schedule_overlap_badge')}</span>
        )}
        {group.items.map((slot) => (
          <TimelineCourseCard
            key={slot.item.id}
            slot={slot}
            showTimeRange={group.items.length > 1 && slot.item.time.trim().length > 0}
            darkTheme={darkTheme}
            onClick={() => onEditClass(slot.item)}
          />
        ))}
      </div>
    </div>
  );
}

function TimelineCourseCard({
  slot,
  showTimeRange,
  darkTheme,
  onClick,
}: {
  slot: ScheduleSlotItem;
  showTimeRange: boolean;
  darkTheme: boolean;
  onClick: () => void;
}) {
  const { t } = useI18n();
  const style = courseColorStyle(slot.item.subject, darkTheme);

  return (
    <button
      type="button"
      className="timeline-course-card"
      onClick={onClick}
      style={{
        background: style.container,
        borderColor: slot.isCurrent ? style.accent : `${style.accent}47`,
        borderWidth: slot.isCurrent ? 1.5 : 1,
      }}
    >
      <span className="timeline-course-bar" style={{ background: style.accent }} />
      <div className="timeline-course-body">
        <div className="row-between" style={{ alignItems: 'flex-start', gap: 8 }}>
          <span className="timeline-course-title" style={{ color: style.onContainer }}>
            {slot.item.subject}
          </span>
          {slot.isCurrent ? (
            <span
              className="timeline-status-pill"
              style={{ background: style.accent, color: style.onAccent }}
            >
              {t('schedule_now_badge')}
            </span>
          ) : slot.minutesUntilStart !== null ? (
            <span
              className="timeline-status-pill"
              style={{
                background: `${style.accent}29`,
                color: style.accent,
              }}
            >
              {formatStartsIn(t, slot.minutesUntilStart)}
            </span>
          ) : null}
        </div>

        {(slot.item.classroom.trim() || showTimeRange) && (
          <div className="row" style={{ gap: 12, flexWrap: 'wrap' }}>
            {slot.item.classroom.trim() && (
              <span
                className="row text-xs"
                style={{ gap: 4, color: style.onContainer, opacity: 0.85 }}
              >
                <Icon name="location" size={13} />
                {slot.item.classroom}
              </span>
            )}
            {showTimeRange && (
              <span
                className="row text-xs"
                style={{ gap: 4, color: style.onContainer, opacity: 0.85 }}
              >
                <Icon name="schedule" size={13} />
                {slot.item.time}
              </span>
            )}
          </div>
        )}
      </div>
    </button>
  );
}

function WeekScheduleGrid({
  weekDays,
  itemsByDay,
  allScheduleItems,
  nowMinutes,
  darkTheme,
  onEditClass,
}: {
  weekDays: WeekDayInfo[];
  itemsByDay: Map<number, ScheduleItem[]>;
  allScheduleItems: ScheduleItem[];
  nowMinutes: number;
  darkTheme: boolean;
  onEditClass: (item: ScheduleItem) => void;
}) {
  const { t } = useI18n();
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const lastAutoScrollKeyRef = useRef<string>('');
  const [containerWidth, setContainerWidth] = useState<number>(0);

  const TIME_AXIS_WIDTH = 46;
  const isCompactPhone = containerWidth > 0 && containerWidth < 680;
  const visibleDays = isCompactPhone ? 5 : 7;
  const dayColumnWidthPx = isCompactPhone
    ? Math.max(54, (containerWidth - TIME_AXIS_WIDTH - 6) / 5)
    : 0;
  const isNextWeekShifted = weekDays.length === 7 && weekDays.every((d) => !d.isToday);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const updateWidth = () => {
      const next = el.clientWidth;
      if (next > 0) setContainerWidth(next);
    };
    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateWidth);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  // Auto-scroll to focus today (centered in 5-day mobile window) on open, day change, or width change
  const autoScrollKey = `${weekDays.map((d) => `${d.dayOfMonth}:${d.isToday ? 1 : 0}`).join(',')}|${visibleDays}|${Math.round(dayColumnWidthPx)}`;
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || containerWidth <= 0 || lastAutoScrollKeyRef.current === autoScrollKey) return;
    const offset = computeWeekGridInitialScrollOffset({
      weekDays,
      visibleDays,
      dayColumnWidthPx,
    });
    el.scrollLeft = offset;
    lastAutoScrollKeyRef.current = autoScrollKey;
  }, [weekDays, visibleDays, dayColumnWidthPx, containerWidth, autoScrollKey]);

  const { startHour, endHour } = useMemo(
    () => computeWeekHourBounds(allScheduleItems),
    [allScheduleItems]
  );
  const totalHours = Math.max(1, endHour - startHour);
  const hourHeightPx = 58;
  const gridHeightPx = totalHours * hourHeightPx;

  const dayLayouts = useMemo(() => {
    const map = new Map<number, ReturnType<typeof buildWeekGridDayLayout>>();
    for (const day of weekDays) {
      map.set(day.dayOfWeek, buildWeekGridDayLayout(itemsByDay.get(day.dayOfWeek) ?? []));
    }
    return map;
  }, [weekDays, itemsByDay]);

  const untimedAll = useMemo(() => {
    const list: ScheduleItem[] = [];
    for (const day of weekDays) {
      const layout = dayLayouts.get(day.dayOfWeek);
      if (layout) list.push(...layout.untimed);
    }
    return list;
  }, [weekDays, dayLayouts]);

  const hours = useMemo(() => {
    const arr: number[] = [];
    for (let h = startHour; h < endHour; h++) arr.push(h);
    return arr;
  }, [startHour, endHour]);

  const gridTemplateColumns = isCompactPhone
    ? `repeat(7, ${dayColumnWidthPx}px)`
    : 'repeat(7, minmax(0, 1fr))';
  const innerWidthStyle = isCompactPhone
    ? { width: TIME_AXIS_WIDTH + dayColumnWidthPx * 7 + 6 }
    : { width: '100%' };

  return (
    <div className="col" style={{ gap: 10 }}>
      {isNextWeekShifted && (
        <div className="row" style={{ gap: 6 }}>
          <span className="badge badge--secondary">{t('schedule_next_week_badge')}</span>
        </div>
      )}
      <div className="week-grid-scroll" ref={scrollContainerRef}>
        <div className="week-grid-inner" style={innerWidthStyle}>
          {/* Header row */}
          <div className="week-grid-header-row">
            <div className="week-grid-time-spacer" />
            <div className="week-grid-days-header" style={{ gridTemplateColumns }}>
              {weekDays.map((dayInfo) => {
                const shortKey = DAY_SHORT_KEYS[dayInfo.dayOfWeek - 1]?.key ?? 'day_short_mon';
                return (
                  <div
                    key={dayInfo.dayOfWeek}
                    className={`week-grid-day-header ${dayInfo.isToday ? 'today' : ''}`}
                  >
                    <span>
                      {t(shortKey)} {dayInfo.dayOfMonth}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Body row */}
          <div className="week-grid-body">
            {/* Time axis */}
            <div className="week-grid-time-axis" style={{ height: gridHeightPx }}>
              {hours.map((h) => (
                <span
                  key={h}
                  className="week-grid-time-label"
                  style={{ top: (h - startHour) * hourHeightPx }}
                >
                  {formatMinutes(h * 60)}
                </span>
              ))}
            </div>

            {/* 7 day columns */}
            <div
              className="week-grid-columns"
              style={{ height: gridHeightPx, gridTemplateColumns }}
            >
              {weekDays.map((dayInfo) => {
                const placedItems = dayLayouts.get(dayInfo.dayOfWeek)?.placed ?? [];
                return (
                  <div
                    key={dayInfo.dayOfWeek}
                    className={`week-grid-day-col ${dayInfo.isToday ? 'today' : ''}`}
                    style={{ height: gridHeightPx }}
                  >
                    {/* Hour horizontal lines */}
                    {Array.from({ length: totalHours + 1 }).map((_, idx) => (
                      <div
                        key={idx}
                        className="week-grid-hour-line"
                        style={{ top: idx * hourHeightPx }}
                      />
                    ))}

                    {/* Current time indicator line on today */}
                    {dayInfo.isToday &&
                      nowMinutes >= startHour * 60 &&
                      nowMinutes <= endHour * 60 && (
                        <div
                          className="week-grid-now-line"
                          style={{
                            top: ((nowMinutes - startHour * 60) / 60) * hourHeightPx,
                          }}
                        />
                      )}

                    {/* Class blocks */}
                    {placedItems.map((placed) => {
                      const startMinClamped = Math.max(
                        startHour * 60,
                        Math.min(endHour * 60, placed.startMinutes)
                      );
                      const endMinClamped = Math.max(
                        startMinClamped + 15,
                        Math.min(endHour * 60, placed.endMinutes)
                      );
                      const topPx = ((startMinClamped - startHour * 60) / 60) * hourHeightPx;
                      const rawHeightPx = ((endMinClamped - startMinClamped) / 60) * hourHeightPx;
                      const blockHeightPx = Math.max(30, rawHeightPx);

                      const colCount = Math.max(1, placed.columnCount);
                      const widthPct = 100 / colCount;
                      const leftPct = widthPct * placed.columnIndex;

                      const style = courseColorStyle(placed.item.subject, darkTheme);
                      const isCurrent =
                        dayInfo.isToday &&
                        nowMinutes >= placed.startMinutes &&
                        nowMinutes < placed.endMinutes;

                      return (
                        <button
                          key={placed.item.id}
                          type="button"
                          className="week-grid-block"
                          title={`${placed.item.subject}${placed.item.time ? ` · ${placed.item.time}` : ''}${placed.item.classroom ? ` · ${placed.item.classroom}` : ''}`}
                          onClick={() => onEditClass(placed.item)}
                          style={{
                            top: topPx + 1,
                            height: Math.max(26, blockHeightPx - 2),
                            left: `calc(${leftPct}% + 2px)`,
                            width: `calc(${widthPct}% - 4px)`,
                            background: style.container,
                            color: style.onContainer,
                            borderColor: isCurrent ? style.accent : `${style.accent}59`,
                            borderWidth: isCurrent ? 1.5 : 1,
                          }}
                        >
                          <span
                            className="week-grid-block-title"
                            style={{
                              WebkitLineClamp: blockHeightPx >= 52 ? 2 : 1,
                            }}
                          >
                            {placed.item.subject}
                          </span>
                          {placed.item.classroom.trim() && blockHeightPx >= 44 && (
                            <span className="week-grid-block-room">{placed.item.classroom}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Untimed classes strip */}
      {untimedAll.length > 0 && (
        <div className="week-untimed-strip">
          <span className="text-xs text-muted" style={{ fontWeight: 600, flexShrink: 0 }}>
            {t('schedule_untimed_label')}:
          </span>
          {untimedAll.map((item) => {
            const style = courseColorStyle(item.subject, darkTheme);
            const shortKey = DAY_SHORT_KEYS[Math.max(0, Math.min(6, item.dayOfWeek - 1))]?.key ?? 'day_short_mon';
            return (
              <button
                key={item.id}
                type="button"
                className="week-untimed-chip"
                onClick={() => onEditClass(item)}
                style={{
                  background: style.container,
                  color: style.onContainer,
                  borderColor: `${style.accent}59`,
                }}
              >
                {t(shortKey)} • {item.subject}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
