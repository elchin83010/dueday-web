import type { AppLanguage, Deadline, PriorityLevel } from '../types/models';

const UNANNOUNCED_DATE_SET = new Set([
  'null',
  'tba',
  'tbd',
  'n/a',
  'none',
  'unknown',
  'not specified',
  'not announced',
  'date not announced',
  'to be announced',
  'не указано',
  'дата не объявлена',
  'belirtilmedi',
  'tarih açıklanmadı',
  'tarih belirtilmedi',
]);

export function isHighPriority(rawPriority: string | null | undefined): boolean {
  const trimmed = (rawPriority ?? '').trim().toLowerCase();
  return (
    trimmed.includes('высок') ||
    trimmed === 'high' ||
    trimmed.includes('yüksek') ||
    trimmed.includes('yuksek')
  );
}

export function normalizePriority(rawPriority: string | null | undefined): PriorityLevel {
  return isHighPriority(rawPriority) ? 'HIGH' : 'MEDIUM';
}

export function cleanSubjectKey(text: string): string {
  return text
    .replace(/^(?:fw|fwd|re):\s*/i, '')
    .trim()
    .toLowerCase();
}

export function canonicalTaskKey(text: string): string {
  return text
    .replace(/^(?:fw|fwd|re):\s*/i, '')
    .replace(/[\[\](){}]/g, ' ')
    .replace(/[-_:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function buildSourceKey(goal: string, date: string): string {
  return `${cleanSubjectKey(goal)}|${date.trim()}`;
}

export type IncomingDeadlineAction =
  | 'ADD'
  | 'UPDATE'
  | 'SKIP_DELETED'
  | 'SKIP_COMPLETED'
  | 'SKIP_USER_EDITED'
  | 'SKIP_DUPLICATE';

export interface DeadlineReconcileIndex {
  deletedKeys: ReadonlySet<string>;
  completedKeys: Set<string>;
  activeByCanonical: Map<string, Deadline>;
  sourceKeys: Set<string>;
  goalMillisPairs: Set<string>;
}

export function buildDeadlineReconcileIndex(
  existingDeadlines: readonly Deadline[],
  deletedKeys: ReadonlySet<string>
): DeadlineReconcileIndex {
  const completedKeys = new Set<string>();
  const activeByCanonical = new Map<string, Deadline>();
  const sourceKeys = new Set<string>();
  const goalMillisPairs = new Set<string>();

  for (const d of existingDeadlines) {
    const taskKey = canonicalTaskKey(d.goal);
    if (taskKey) {
      if (d.isCompleted) {
        completedKeys.add(taskKey);
      } else if (!activeByCanonical.has(taskKey)) {
        activeByCanonical.set(taskKey, d);
      }
    }
    sourceKeys.add(buildSourceKey(d.goal, d.date));
    if (d.sourceKey.trim()) sourceKeys.add(d.sourceKey.trim());
    if (d.dateMillis > 0 && taskKey) {
      goalMillisPairs.add(`${taskKey}|${d.dateMillis}`);
    }
  }

  return { deletedKeys, completedKeys, activeByCanonical, sourceKeys, goalMillisPairs };
}

export function classifyIncomingDeadline(
  item: Pick<Deadline, 'goal' | 'whatToSubmit' | 'priority' | 'date' | 'dateMillis'>,
  index: DeadlineReconcileIndex,
  defaultSeeEmailLabel: string
): { action: IncomingDeadlineAction; existing?: Deadline } {
  const taskKey = canonicalTaskKey(item.goal);
  if (!taskKey) return { action: 'SKIP_DUPLICATE' };

  if (index.deletedKeys.has(taskKey)) {
    return { action: 'SKIP_DELETED' };
  }
  if (index.completedKeys.has(taskKey)) {
    return { action: 'SKIP_COMPLETED' };
  }

  const existing = index.activeByCanonical.get(taskKey);
  if (existing) {
    if (existing.isUserEdited) {
      return { action: 'SKIP_USER_EDITED', existing };
    }
    const cleanDate = item.date.trim();
    const cleanDeliverable = item.whatToSubmit.trim();
    const dateChanged =
      (cleanDate !== '' && existing.date.trim() !== cleanDate) ||
      (item.dateMillis > 0 && existing.dateMillis !== item.dateMillis);
    const deliverableChanged =
      cleanDeliverable !== '' &&
      cleanDeliverable !== existing.whatToSubmit.trim() &&
      cleanDeliverable !== defaultSeeEmailLabel;
    const priorityChanged = normalizePriority(item.priority) !== normalizePriority(existing.priority);

    if (dateChanged || deliverableChanged || priorityChanged) {
      return { action: 'UPDATE', existing };
    }
    return { action: 'SKIP_DUPLICATE', existing };
  }

  const sourceKey = buildSourceKey(item.goal, item.date);
  if (index.sourceKeys.has(sourceKey)) {
    return { action: 'SKIP_DUPLICATE' };
  }
  if (item.dateMillis > 0 && index.goalMillisPairs.has(`${taskKey}|${item.dateMillis}`)) {
    return { action: 'SKIP_DUPLICATE' };
  }

  return { action: 'ADD' };
}

export function reconcileIncomingDeadlines(
  incoming: ReadonlyArray<Omit<Deadline, 'id'>>,
  existingDeadlines: readonly Deadline[],
  deletedKeys: ReadonlySet<string>,
  defaultSeeEmailLabel: string
): {
  toAdd: Array<Omit<Deadline, 'id'>>;
  toUpdate: Deadline[];
  skippedDuplicates: number;
} {
  const index = buildDeadlineReconcileIndex(existingDeadlines, deletedKeys);
  const toAdd: Array<Omit<Deadline, 'id'>> = [];
  const toUpdateById = new Map<number, Deadline>();
  let skippedDuplicates = 0;

  for (const item of incoming) {
    const cleanGoal = item.goal.trim();
    const cleanDate = item.date.trim();
    const cleanDeliverable = item.whatToSubmit.trim();
    const normalizedPriority = normalizePriority(item.priority);
    const taskKey = canonicalTaskKey(cleanGoal);
    if (!taskKey) continue;

    const classification = classifyIncomingDeadline(
      {
        goal: cleanGoal,
        whatToSubmit: cleanDeliverable,
        priority: normalizedPriority,
        date: cleanDate,
        dateMillis: item.dateMillis,
      },
      index,
      defaultSeeEmailLabel
    );

    const sourceKey = buildSourceKey(cleanGoal, cleanDate);

    if (classification.action === 'UPDATE' && classification.existing) {
      const existing = classification.existing;
      const updated: Deadline = {
        ...existing,
        date: cleanDate || existing.date,
        dateMillis: item.dateMillis > 0 ? item.dateMillis : existing.dateMillis,
        whatToSubmit:
          cleanDeliverable && cleanDeliverable !== defaultSeeEmailLabel
            ? cleanDeliverable
            : existing.whatToSubmit,
        priority: normalizedPriority,
        sourceKey,
        sourceEmailId: item.sourceEmailId || existing.sourceEmailId,
        sourceType: item.sourceType || existing.sourceType,
      };
      index.activeByCanonical.set(taskKey, updated);
      index.sourceKeys.add(sourceKey);
      if (updated.dateMillis > 0) {
        index.goalMillisPairs.add(`${taskKey}|${updated.dateMillis}`);
      }
      if (updated.id < 0) {
        const addIdx = -updated.id - 1;
        const { id: _tempId, ...rest } = updated;
        toAdd[addIdx] = rest;
      } else {
        toUpdateById.set(updated.id, updated);
      }
    } else if (classification.action === 'ADD') {
      const created: Omit<Deadline, 'id'> = {
        ...item,
        goal: cleanGoal,
        whatToSubmit: cleanDeliverable || defaultSeeEmailLabel,
        priority: normalizedPriority,
        date: cleanDate,
        sourceKey,
      };
      toAdd.push(created);
      index.activeByCanonical.set(taskKey, { ...created, id: -toAdd.length });
      index.sourceKeys.add(sourceKey);
      if (created.dateMillis > 0) {
        index.goalMillisPairs.add(`${taskKey}|${created.dateMillis}`);
      }
    } else {
      skippedDuplicates += 1;
    }
  }

  return {
    toAdd,
    toUpdate: Array.from(toUpdateById.values()),
    skippedDuplicates,
  };
}

export function isValidHttpsUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!/^https:\/\//i.test(trimmed)) return false;
  if (trimmed.length <= 'https://'.length) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

export function openHttpsUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!isValidHttpsUrl(trimmed)) return false;
  window.open(trimmed, '_blank', 'noopener,noreferrer');
  return true;
}

export function parseUtcDateString(dateStr: string): number {
  const trimmed = dateStr.trim();
  if (!trimmed) return 0;

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    const ms = Date.UTC(y, m - 1, d);
    const check = new Date(ms);
    if (
      check.getUTCFullYear() === y &&
      check.getUTCMonth() === m - 1 &&
      check.getUTCDate() === d
    ) {
      return ms;
    }
    return 0;
  }

  const dmyMatch = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    const ms = Date.UTC(y, m - 1, d);
    const check = new Date(ms);
    if (
      check.getUTCFullYear() === y &&
      check.getUTCMonth() === m - 1 &&
      check.getUTCDate() === d
    ) {
      return ms;
    }
    return 0;
  }

  return 0;
}

export function formatUtcDdMmYyyy(dateMillis: number): string {
  if (dateMillis <= 0) return '';
  const dt = new Date(dateMillis);
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = dt.getUTCFullYear();
  return `${dd}.${mm}.${yyyy}`;
}

export function formatUtcIsoDate(dateMillis: number): string {
  if (dateMillis <= 0) return '';
  const dt = new Date(dateMillis);
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = dt.getUTCFullYear();
  return `${yyyy}-${mm}-${dd}`;
}

export function getLocaleTag(lang: AppLanguage): string {
  if (lang === 'ru') return 'ru-RU';
  if (lang === 'tr') return 'tr-TR';
  return 'en-US';
}

export function formatDateFromMillis(dateMillis: number, lang: AppLanguage, utc = true): string {
  if (dateMillis <= 0) return '';
  return new Intl.DateTimeFormat(getLocaleTag(lang), {
    dateStyle: 'medium',
    timeZone: utc ? 'UTC' : undefined,
  }).format(new Date(dateMillis));
}

function isUnannouncedDateText(trimmed: string): boolean {
  if (!trimmed) return true;
  return UNANNOUNCED_DATE_SET.has(trimmed.toLowerCase());
}

export function formatDeadlineDate(
  rawDate: string,
  dateMillis: number,
  lang: AppLanguage,
  unannouncedLabel: string
): string {
  const trimmed = rawDate.trim();

  if (isUnannouncedDateText(trimmed)) {
    return dateMillis > 0 ? formatDateFromMillis(dateMillis, lang, true) : unannouncedLabel;
  }

  const dateTimeMatch = /^(\d{2}\.\d{2}\.\d{4}),\s*(\d{1,2}:\d{2})$/.exec(trimmed);
  if (dateTimeMatch) {
    const ms = parseUtcDateString(dateTimeMatch[1]);
    if (ms > 0) {
      return `${formatDateFromMillis(ms, lang, true)}, ${dateTimeMatch[2]}`;
    }
  }

  const isStandard =
    /^\d{2}\.\d{2}\.\d{4}$/.test(trimmed) || /^\d{4}-\d{2}-\d{2}$/.test(trimmed);
  if (isStandard && dateMillis > 0) {
    return formatDateFromMillis(dateMillis, lang, true);
  }

  if (dateMillis > 0) {
    return formatDateFromMillis(dateMillis, lang, true);
  }

  return trimmed || unannouncedLabel;
}

export interface CalendarDate {
  year: number;
  month: number; // 1..12
  dayOfMonth: number; // 1..31
}

/**
 * Pure integer proleptic Gregorian calendar date to Unix epoch day (1970-01-01 = 0).
 * Immune to DST transitions and local timezone hour offsets (port of Android DeadlineDateHelper).
 */
export function toEpochDay(year: number, month: number, dayOfMonth: number): number {
  const y = year - (month <= 2 ? 1 : 0);
  const era = Math.trunc((y >= 0 ? y : y - 399) / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + dayOfMonth - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

export function calendarDateFromUtcMillis(dateMillis: number): CalendarDate {
  const dt = new Date(dateMillis);
  return {
    year: dt.getUTCFullYear(),
    month: dt.getUTCMonth() + 1,
    dayOfMonth: dt.getUTCDate(),
  };
}

export function todayCalendarDate(now: Date = new Date()): CalendarDate {
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    dayOfMonth: now.getDate(),
  };
}

export function parseDeadlineCalendarDate(
  rawDate = '',
  dateMillis = 0
): CalendarDate | null {
  if (dateMillis > 0) {
    return calendarDateFromUtcMillis(dateMillis);
  }
  const dateOnly = rawDate.trim().split(',')[0].trim();
  if (!dateOnly) return null;
  const parsedMillis = parseUtcDateString(dateOnly);
  if (parsedMillis <= 0) return null;
  return calendarDateFromUtcMillis(parsedMillis);
}

export function calculateRemainingCalendarDays(
  targetDateMillis: number,
  rawDate = '',
  now: Date = new Date()
): number | null {
  const targetDate = parseDeadlineCalendarDate(rawDate, targetDateMillis);
  if (!targetDate) return null;
  const currentDate = todayCalendarDate(now);
  const targetEpochDay = toEpochDay(targetDate.year, targetDate.month, targetDate.dayOfMonth);
  const todayEpochDay = toEpochDay(currentDate.year, currentDate.month, currentDate.dayOfMonth);
  return targetEpochDay - todayEpochDay;
}

export function getDaysRemainingNumber(
  dateMillis: number,
  rawDate = '',
  now: Date = new Date()
): number {
  const diff = calculateRemainingCalendarDays(dateMillis, rawDate, now);
  return diff === null ? 999 : diff;
}

export function getTodayDayOfWeek(): number {
  const jsDay = new Date().getDay(); // 0 = Sun, 1 = Mon .. 6 = Sat
  return jsDay === 0 ? 7 : jsDay;
}

export interface ParsedDeadlineFormDate {
  isoDate: string; // YYYY-MM-DD for <input type="date">
  ddMmYyyy: string;
  dateMillis: number;
  time: string;
}

export function parseDeadlineForForm(deadline: Deadline | null): ParsedDeadlineFormDate {
  if (!deadline) {
    return { isoDate: '', ddMmYyyy: '', dateMillis: 0, time: '' };
  }

  const raw = deadline.date.trim();
  const timeMatch = /\b(\d{1,2}):(\d{2})\b/.exec(raw);
  let extractedTime = '';
  if (timeMatch) {
    const hh = Math.min(23, Math.max(0, Number(timeMatch[1])));
    const mm = Math.min(59, Math.max(0, Number(timeMatch[2])));
    extractedTime = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }

  let resolvedMillis = deadline.dateMillis;
  if (resolvedMillis <= 0 && raw) {
    const dateOnly = raw.split(',')[0].trim();
    resolvedMillis = parseUtcDateString(dateOnly);
  }

  return {
    isoDate: resolvedMillis > 0 ? formatUtcIsoDate(resolvedMillis) : '',
    ddMmYyyy: resolvedMillis > 0 ? formatUtcDdMmYyyy(resolvedMillis) : raw.split(',')[0].trim(),
    dateMillis: resolvedMillis,
    time: extractedTime,
  };
}

export function parseSyllabusDate(
  rawIsoDate: string | null | undefined,
  rawDisplayDate: string
): { date: string; dateMillis: number } {
  let millis = 0;
  if (rawIsoDate && rawIsoDate.trim()) {
    millis = parseUtcDateString(rawIsoDate.trim());
  }
  if (millis <= 0 && rawDisplayDate.trim()) {
    const datePart = rawDisplayDate.split(',')[0].trim();
    millis = parseUtcDateString(datePart);
  }
  return {
    date: millis > 0 ? formatUtcDdMmYyyy(millis) : '',
    dateMillis: millis,
  };
}

// Exact port of Android MailChecker.resolveDeadlineDate:
// NEVER invents today's date; keeps dateMillis = 0 and date = "" when no exact date exists.
export function resolveEmailDeadlineDate(
  rawIsoDate: string | null | undefined,
  rawDisplayDate: string
): { date: string; dateMillis: number; time: string } {
  const cleanedIso =
    rawIsoDate && rawIsoDate.trim() && rawIsoDate.trim().toLowerCase() !== 'null'
      ? rawIsoDate.trim()
      : '';
  const rawDisplay = rawDisplayDate.trim();

  let dateMillis = 0;
  if (cleanedIso) {
    dateMillis = parseUtcDateString(cleanedIso);
  }
  if (dateMillis === 0 && rawDisplay) {
    const datePart = rawDisplay.split(',')[0].trim();
    dateMillis = parseUtcDateString(datePart);
  }

  if (dateMillis <= 0) {
    return { date: '', dateMillis: 0, time: '' };
  }

  const formattedDate = formatUtcDdMmYyyy(dateMillis);
  const timeMatch = /\b(\d{1,2}):(\d{2})\b/.exec(rawDisplay);
  const time = timeMatch
    ? `${String(Math.min(23, Math.max(0, Number(timeMatch[1])))).padStart(2, '0')}:${String(
        Math.min(59, Math.max(0, Number(timeMatch[2])))
      ).padStart(2, '0')}`
    : '';

  return {
    date: time ? `${formattedDate}, ${time}` : formattedDate,
    dateMillis,
    time,
  };
}

function resolveEffectiveDateMillis(item: Pick<Deadline, 'date' | 'dateMillis'>): number {
  if (item.dateMillis > 0) return item.dateMillis;
  const cal = parseDeadlineCalendarDate(item.date, 0);
  return cal ? Date.UTC(cal.year, cal.month - 1, cal.dayOfMonth) : 0;
}

export function sortActiveDeadlines(items: Deadline[], ascending: boolean): Deadline[] {
  return [...items].sort((a, b) => {
    const aMs = resolveEffectiveDateMillis(a);
    const bMs = resolveEffectiveDateMillis(b);
    const aHasDate = aMs > 0 ? 0 : 1;
    const bHasDate = bMs > 0 ? 0 : 1;
    if (aHasDate !== bHasDate) return aHasDate - bHasDate;
    return ascending ? aMs - bMs : bMs - aMs;
  });
}

export function sortArchivedDeadlines(items: Deadline[]): Deadline[] {
  return [...items].sort((a, b) => {
    if (b.completedAt !== a.completedAt) return b.completedAt - a.completedAt;
    const aHasDate = a.dateMillis > 0 ? 0 : 1;
    const bHasDate = b.dateMillis > 0 ? 0 : 1;
    if (aHasDate !== bHasDate) return aHasDate - bHasDate;
    return b.dateMillis - a.dateMillis;
  });
}
