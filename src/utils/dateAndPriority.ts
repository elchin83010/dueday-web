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

export function buildSourceKey(goal: string, date: string): string {
  return `${cleanSubjectKey(goal)}|${date.trim()}`;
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

export function getDaysRemainingNumber(dateMillis: number): number {
  if (dateMillis <= 0) return 999;
  const now = new Date();
  const nowUtcMidnight = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const targetDt = new Date(dateMillis);
  const targetUtcMidnight = Date.UTC(
    targetDt.getUTCFullYear(),
    targetDt.getUTCMonth(),
    targetDt.getUTCDate()
  );
  return Math.trunc((targetUtcMidnight - nowUtcMidnight) / (1000 * 60 * 60 * 24));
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

export function sortActiveDeadlines(items: Deadline[], ascending: boolean): Deadline[] {
  return [...items].sort((a, b) => {
    const aHasDate = a.dateMillis > 0 ? 0 : 1;
    const bHasDate = b.dateMillis > 0 ? 0 : 1;
    if (aHasDate !== bHasDate) return aHasDate - bHasDate;
    return ascending ? a.dateMillis - b.dateMillis : b.dateMillis - a.dateMillis;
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
