import type { TranslationKey } from '../i18n/translations';
import type { ScheduleItem } from '../types/models';

export interface WeekDayInfo {
  dayOfWeek: number; // 1 = Monday .. 7 = Sunday
  dayOfMonth: number;
  isToday: boolean;
}

export interface ParsedTimeRange {
  startMinutes: number;
  endMinutes: number;
}

export interface ScheduleSlotItem {
  item: ScheduleItem;
  parsedTime: ParsedTimeRange | null;
  isCurrent: boolean;
  minutesUntilStart: number | null;
}

export type DayTimelineEntry =
  | {
      kind: 'CLASS_GROUP';
      startMinutes: number | null;
      endMinutes: number | null;
      items: ScheduleSlotItem[];
    }
  | {
      kind: 'BREAK_GAP';
      durationMinutes: number;
    };

export interface WeekGridPlacedItem {
  item: ScheduleItem;
  startMinutes: number;
  endMinutes: number;
  columnIndex: number;
  columnCount: number;
}

export interface CourseColorStyle {
  accent: string;
  container: string;
  onContainer: string;
  onAccent: string;
}

const LIGHT_COURSE_PALETTE: readonly CourseColorStyle[] = [
  { accent: '#1D4ED8', container: '#EFF6FF', onContainer: '#1E3A8A', onAccent: '#FFFFFF' },
  { accent: '#0F766E', container: '#F0FDFA', onContainer: '#134E4A', onAccent: '#FFFFFF' },
  { accent: '#6D28D9', container: '#F5F3FF', onContainer: '#4C1D95', onAccent: '#FFFFFF' },
  { accent: '#B45309', container: '#FFFBEB', onContainer: '#78350F', onAccent: '#FFFFFF' },
  { accent: '#BE185D', container: '#FDF2F8', onContainer: '#831843', onAccent: '#FFFFFF' },
  { accent: '#047857', container: '#ECFDF5', onContainer: '#064E3B', onAccent: '#FFFFFF' },
  { accent: '#4338CA', container: '#EEF2FF', onContainer: '#312E81', onAccent: '#FFFFFF' },
  { accent: '#0369A1', container: '#F0F9FF', onContainer: '#0C4A6E', onAccent: '#FFFFFF' },
];

const DARK_COURSE_PALETTE: readonly CourseColorStyle[] = [
  { accent: '#60A5FA', container: '#172554', onContainer: '#DBEAFE', onAccent: '#0B1528' },
  { accent: '#2DD4BF', container: '#134E4A', onContainer: '#CCFBF1', onAccent: '#082421' },
  { accent: '#A78BFA', container: '#2E1065', onContainer: '#EDE9FE', onAccent: '#180838' },
  { accent: '#FBBF24', container: '#451A03', onContainer: '#FEF3C7', onAccent: '#230E02' },
  { accent: '#F472B6', container: '#500724', onContainer: '#FCE7F3', onAccent: '#2A0413' },
  { accent: '#34D399', container: '#064E3B', onContainer: '#D1FAE5', onAccent: '#03281E' },
  { accent: '#818CF8', container: '#1E1B4B', onContainer: '#E0E7FF', onAccent: '#0E0D29' },
  { accent: '#38BDF8', container: '#082F49', onContainer: '#E0F2FE', onAccent: '#051A29' },
];

export function toIsoDayOfWeek(jsDay: number): number {
  return jsDay === 0 ? 7 : jsDay;
}

export function buildCurrentWeekDays(
  reference: Date = new Date(),
  advanceWeekendToNextWeek = false
): WeekDayInfo[] {
  const todayIso = toIsoDayOfWeek(reference.getDay());
  const shouldAdvance = advanceWeekendToNextWeek && (todayIso === 6 || todayIso === 7);
  const mondayOffsetDays = -(todayIso - 1) + (shouldAdvance ? 7 : 0);
  const monday = new Date(
    reference.getFullYear(),
    reference.getMonth(),
    reference.getDate() + mondayOffsetDays
  );
  const result: WeekDayInfo[] = [];
  for (let dayIso = 1; dayIso <= 7; dayIso++) {
    const dayDate = new Date(
      monday.getFullYear(),
      monday.getMonth(),
      monday.getDate() + (dayIso - 1)
    );
    result.push({
      dayOfWeek: dayIso,
      dayOfMonth: dayDate.getDate(),
      isToday: !shouldAdvance && dayIso === todayIso,
    });
  }
  return result;
}

export function computeWeekGridInitialScrollOffset(params: {
  weekDays: readonly WeekDayInfo[];
  visibleDays: number;
  dayColumnWidthPx: number;
}): number {
  const { weekDays, visibleDays, dayColumnWidthPx } = params;
  if (visibleDays >= weekDays.length || dayColumnWidthPx <= 0) return 0;
  const todayIndex = weekDays.findIndex((d) => d.isToday);
  if (todayIndex < 0) return 0;
  const maxStartIndex = Math.max(0, weekDays.length - visibleDays);
  const startIndex = Math.max(0, Math.min(maxStartIndex, todayIndex - Math.floor(visibleDays / 2)));
  return Math.round(startIndex * dayColumnWidthPx);
}

export function parseTimeRange(timeStr: string): ParsedTimeRange | null {
  const regex = /(\d{1,2})[:.](\d{2})/g;
  const matches: Array<{ h: number; m: number }> = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(timeStr)) !== null) {
    const h = Number(match[1]);
    const m = Number(match[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      matches.push({ h, m });
    }
  }
  if (matches.length === 0) return null;

  const startMinutes = matches[0].h * 60 + matches[0].m;
  if (matches.length === 1) {
    return {
      startMinutes,
      endMinutes: Math.min(startMinutes + 50, 23 * 60 + 59),
    };
  }

  const rawEnd = matches[1].h * 60 + matches[1].m;
  const endMinutes = rawEnd > startMinutes ? rawEnd : Math.min(startMinutes + 50, 23 * 60 + 59);
  return { startMinutes, endMinutes };
}

export function formatMinutes(minutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60, Math.trunc(minutes)));
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function javaStringHashCode(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (Math.imul(31, hash) + str.charCodeAt(i)) | 0;
  }
  return hash;
}

export function courseColorStyle(subject: string, darkTheme: boolean): CourseColorStyle {
  let key = subject.trim().replace(/\s+/g, ' ').toLowerCase();
  const parenIdx = key.indexOf(' (');
  if (parenIdx >= 0) key = key.slice(0, parenIdx);
  const dashIdx = key.indexOf(' -');
  if (dashIdx >= 0) key = key.slice(0, dashIdx);
  key = key.trim() || 'default';

  const palette = darkTheme ? DARK_COURSE_PALETTE : LIGHT_COURSE_PALETTE;
  const index = Math.abs(javaStringHashCode(key)) % palette.length;
  return palette[index];
}

export function buildDayTimelineEntries(
  items: ScheduleItem[],
  isToday: boolean,
  nowMinutes: number
): DayTimelineEntry[] {
  if (items.length === 0) return [];

  const parsedEntries = items.map((item) => ({ item, range: parseTimeRange(item.time) }));
  const timedEntries = parsedEntries
    .filter((e): e is { item: ScheduleItem; range: ParsedTimeRange } => e.range !== null)
    .sort(
      (a, b) =>
        a.range.startMinutes - b.range.startMinutes ||
        a.range.endMinutes - b.range.endMinutes ||
        a.item.id - b.item.id
    );
  const untimedEntries = parsedEntries
    .filter((e) => e.range === null)
    .sort((a, b) => a.item.id - b.item.id);

  const nextUpcomingStartMinutes = isToday
    ? timedEntries.find((e) => e.range.startMinutes > nowMinutes)?.range.startMinutes ?? null
    : null;

  const toSlotItem = (item: ScheduleItem, range: ParsedTimeRange | null): ScheduleSlotItem => {
    const isCurrent =
      isToday && range !== null && nowMinutes >= range.startMinutes && nowMinutes < range.endMinutes;
    const minutesUntilStart =
      isToday &&
      !isCurrent &&
      range !== null &&
      nextUpcomingStartMinutes !== null &&
      range.startMinutes === nextUpcomingStartMinutes
        ? range.startMinutes - nowMinutes
        : null;
    return { item, parsedTime: range, isCurrent, minutesUntilStart };
  };

  const result: DayTimelineEntry[] = [];
  let currentGroupSlots: ScheduleSlotItem[] = [];
  let groupMinStart = 0;
  let groupMaxEnd = 0;
  let lastGroupMaxEnd: number | null = null;

  for (const { item, range } of timedEntries) {
    const slot = toSlotItem(item, range);
    if (currentGroupSlots.length === 0) {
      currentGroupSlots.push(slot);
      groupMinStart = range.startMinutes;
      groupMaxEnd = range.endMinutes;
    } else if (range.startMinutes < groupMaxEnd) {
      currentGroupSlots.push(slot);
      if (range.endMinutes > groupMaxEnd) {
        groupMaxEnd = range.endMinutes;
      }
    } else {
      if (lastGroupMaxEnd !== null) {
        const breakMin = groupMinStart - lastGroupMaxEnd;
        if (breakMin > 0) {
          result.push({ kind: 'BREAK_GAP', durationMinutes: breakMin });
        }
      }
      result.push({
        kind: 'CLASS_GROUP',
        startMinutes: groupMinStart,
        endMinutes: groupMaxEnd,
        items: [...currentGroupSlots],
      });
      lastGroupMaxEnd = groupMaxEnd;

      currentGroupSlots = [slot];
      groupMinStart = range.startMinutes;
      groupMaxEnd = range.endMinutes;
    }
  }

  if (currentGroupSlots.length > 0) {
    if (lastGroupMaxEnd !== null) {
      const breakMin = groupMinStart - lastGroupMaxEnd;
      if (breakMin > 0) {
        result.push({ kind: 'BREAK_GAP', durationMinutes: breakMin });
      }
    }
    result.push({
      kind: 'CLASS_GROUP',
      startMinutes: groupMinStart,
      endMinutes: groupMaxEnd,
      items: [...currentGroupSlots],
    });
  }

  if (untimedEntries.length > 0) {
    result.push({
      kind: 'CLASS_GROUP',
      startMinutes: null,
      endMinutes: null,
      items: untimedEntries.map((e) => toSlotItem(e.item, null)),
    });
  }

  return result;
}

export function buildWeekGridDayLayout(
  items: ScheduleItem[]
): { placed: WeekGridPlacedItem[]; untimed: ScheduleItem[] } {
  if (items.length === 0) return { placed: [], untimed: [] };

  const timed: Array<{ item: ScheduleItem; range: ParsedTimeRange }> = [];
  const untimed: ScheduleItem[] = [];

  for (const item of items) {
    const parsed = parseTimeRange(item.time);
    if (parsed) {
      timed.push({ item, range: parsed });
    } else {
      untimed.push(item);
    }
  }

  timed.sort(
    (a, b) =>
      a.range.startMinutes - b.range.startMinutes ||
      a.range.endMinutes - b.range.endMinutes ||
      a.item.id - b.item.id
  );

  const placed: WeekGridPlacedItem[] = [];
  let cluster: Array<{ item: ScheduleItem; range: ParsedTimeRange }> = [];
  let clusterMaxEnd = -1;

  const flushCluster = () => {
    if (cluster.length === 0) return;
    const columnEnds: number[] = [];
    const assigned: Array<{ entry: { item: ScheduleItem; range: ParsedTimeRange }; colIdx: number }> = [];
    for (const entry of cluster) {
      const colIdx = columnEnds.findIndex((endMin) => endMin <= entry.range.startMinutes);
      if (colIdx >= 0) {
        columnEnds[colIdx] = entry.range.endMinutes;
        assigned.push({ entry, colIdx });
      } else {
        columnEnds.push(entry.range.endMinutes);
        assigned.push({ entry, colIdx: columnEnds.length - 1 });
      }
    }
    const totalCols = Math.max(1, columnEnds.length);
    for (const { entry, colIdx } of assigned) {
      placed.push({
        item: entry.item,
        startMinutes: entry.range.startMinutes,
        endMinutes: entry.range.endMinutes,
        columnIndex: colIdx,
        columnCount: totalCols,
      });
    }
  };

  for (const entry of timed) {
    if (cluster.length === 0) {
      cluster.push(entry);
      clusterMaxEnd = entry.range.endMinutes;
    } else if (entry.range.startMinutes < clusterMaxEnd) {
      cluster.push(entry);
      if (entry.range.endMinutes > clusterMaxEnd) {
        clusterMaxEnd = entry.range.endMinutes;
      }
    } else {
      flushCluster();
      cluster = [entry];
      clusterMaxEnd = entry.range.endMinutes;
    }
  }
  flushCluster();

  return { placed, untimed };
}

export function computeWeekHourBounds(allItems: ScheduleItem[]): { startHour: number; endHour: number } {
  const ranges = allItems
    .map((item) => parseTimeRange(item.time))
    .filter((r): r is ParsedTimeRange => r !== null);
  if (ranges.length === 0) return { startHour: 8, endHour: 18 };
  const rawMin = Math.min(...ranges.map((r) => Math.floor(r.startMinutes / 60)));
  const rawMax = Math.max(...ranges.map((r) => Math.floor((r.endMinutes + 59) / 60)));
  const minHour = Math.max(0, Math.min(22, rawMin));
  const maxHour = Math.max(minHour + 1, Math.min(24, rawMax));
  return {
    startHour: Math.min(8, minHour),
    endHour: Math.max(18, maxHour),
  };
}

export function formatBreakDuration(
  t: (key: TranslationKey, ...args: Array<string | number>) => string,
  durationMinutes: number
): string {
  const safe = Math.max(1, Math.trunc(durationMinutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours > 0 && mins === 0) return t('schedule_break_hours', hours);
  if (hours === 0) return t('schedule_break_minutes', mins);
  return t('schedule_break_hours_minutes', hours, mins);
}

export function formatStartsIn(
  t: (key: TranslationKey, ...args: Array<string | number>) => string,
  minutesUntilStart: number
): string {
  const safe = Math.max(1, Math.trunc(minutesUntilStart));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours === 0) return t('schedule_in_minutes', mins);
  if (mins === 0) return t('schedule_in_hours', hours);
  return t('schedule_in_hours_minutes', hours, mins);
}
