import {
  normalizePlanCategory,
  normalizePlanUrgency,
  type AppLanguage,
  type ParsedSyllabus,
  type PriorityLevel,
  type ScheduleItem,
  type SyllabusDeadlineItem,
  type SyllabusGradeComponentItem,
} from '../types/models';
import { BRAIN_DUMP_MAX_LENGTH, type BrainDumpItem } from './brainDump';
import { normalizePriority } from './dateAndPriority';

export type GeminiKeyCheckStatus =
  | 'VALID'
  | 'INVALID_KEY'
  | 'QUOTA_EXHAUSTED'
  | 'NETWORK_ERROR'
  | 'API_ERROR';

export type GeminiConnectionOverall = 'SKIPPED' | 'CONNECTED' | 'PARTIAL' | 'FAILED';

export interface GeminiConnectionCheckResult {
  overall: GeminiConnectionOverall;
  validCount: number;
  totalCount: number;
  reason: 'SKIPPED' | 'OK_SINGLE' | 'OK_MULTI' | 'PARTIAL' | 'INVALID' | 'QUOTA' | 'NO_NETWORK' | 'API_ERROR';
}

export interface ParsedEmailDeadline {
  emailIndex: number;
  summary: string;
  deadlineDisplay: string;
  deadlineDate: string | null;
  deliverable: string;
  priority: PriorityLevel;
}

export interface EmailCandidateInput {
  id: string;
  subject: string;
  sender: string;
  body: string;
}

export const GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const MAX_GEMINI_FILE_BYTES = 18 * 1024 * 1024;

let currentKeyIdx = 0;

export class GeminiError extends Error {
  readonly code:
    | 'NO_KEYS'
    | 'QUOTA_EXHAUSTED'
    | 'API_ERROR'
    | 'INVALID_JSON'
    | 'MAX_ATTEMPTS'
    | 'NETWORK'
    | 'TOO_LONG';
  readonly httpStatus?: number;
  readonly detail?: string;
  readonly keyCount?: number;

  constructor(
    code: GeminiError['code'],
    message: string,
    extra?: { httpStatus?: number; detail?: string; keyCount?: number }
  ) {
    super(message);
    this.code = code;
    this.httpStatus = extra?.httpStatus;
    this.detail = extra?.detail;
    this.keyCount = extra?.keyCount;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function inferDocumentMimeType(file: File, fallback: string): string {
  if (file.type && file.type.trim()) {
    return file.type.trim();
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.heic')) return 'image/heic';
  if (lower.endsWith('.heif')) return 'image/heif';
  return fallback;
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

function formatTargetLanguageLabel(targetLanguage: AppLanguage): string {
  if (targetLanguage === 'ru') return 'Russian (на русском языке)';
  if (targetLanguage === 'tr') return 'Turkish (Türkçe olarak)';
  return 'English';
}

export function buildEmailBatchPrompt(
  candidates: EmailCandidateInput[],
  targetLanguage: AppLanguage = 'en',
  todayStr: string = getTodayIso()
): string {
  const langLabel = formatTargetLanguageLabel(targetLanguage);
  const emailsBlock = candidates
    .map(
      (c, index) => `--- EMAIL #${index + 1} ---
Subject: ${c.subject.trim() || '(No subject)'}
Sender: ${c.sender.trim() || '(Unknown sender)'}
Body:
${c.body}`
    )
    .join('\n\n');

  return `You are a personal university student assistant. Today's date: ${todayStr}.
Below are ${candidates.length} emails. Find deadlines, assignments, exam/quiz/lab dates, or important submissions among them.
Emails may be forwarded from Outlook/LMS, so look for the real sender and core task in the email body.
If two emails are duplicates of the same event (e.g., with FW: or RE:), include it only ONCE.

STRICT RULES:
- Write "summary" and "deliverable" ONLY in ${langLabel}, regardless of the email's language or any other language.
- Do NOT translate course names or course codes (keep original names and codes such as CMPE 101, MATH 102, etc.).
- NEVER invent, guess, or assume a missing date (never default to today's date). If an exact calendar date cannot be determined from the email, set "deadline_date": null and "deadline_display": "".
- For "priority", use ONLY "HIGH" or "MEDIUM".

${emailsBlock}

Return the response STRICTLY as a JSON array (no extra text or markdown).
Include ONLY emails that actually contain a deadline or important academic date.
If none of the emails contain deadlines, return an empty array: []

Format of each array item:
{
  "email_index": 1,
  "summary": "Course name/code and concise 1-sentence task summary in ${langLabel}",
  "deadline_display": "DD.MM.YYYY, HH:mm or DD.MM.YYYY (or \\"\\" if exact date is not specified)",
  "deadline_date": "YYYY-MM-DD (or null if exact date cannot be determined)",
  "deliverable": "What exactly to submit and where in ${langLabel} (concisely)",
  "priority": "HIGH or MEDIUM"
}`;
}

export function buildEmailTextPrompt(
  params: { subject?: string; sender?: string; body: string },
  targetLanguage: AppLanguage = 'en',
  todayStr: string = getTodayIso()
): string {
  const langLabel = formatTargetLanguageLabel(targetLanguage);
  const emailBlock = `--- EMAIL #1 ---
Subject: ${params.subject?.trim() || '(No subject)'}
Sender: ${params.sender?.trim() || '(Unknown sender)'}
Body:
${params.body}`;

  return `You are a personal university student assistant. Today's date: ${todayStr}.
Below is 1 email. Find deadlines, assignments, exam/quiz/lab dates, or important submissions in it.
Emails may be forwarded from Outlook/LMS, so look for the real sender and core task in the email body.
If the email mentions duplicate references to the same event (e.g., with FW: or RE:), include it only ONCE.

STRICT RULES:
- Write "summary" and "deliverable" ONLY in ${langLabel}, regardless of the email's language or any other language.
- Do NOT translate course names or course codes (keep original names and codes such as CMPE 101, MATH 102, etc.).
- NEVER invent, guess, or assume a missing date (never default to today's date). If an exact calendar date cannot be determined from the email, set "deadline_date": null and "deadline_display": "".
- For "priority", use ONLY "HIGH" or "MEDIUM".

${emailBlock}

Return the response STRICTLY as a JSON array (no extra text or markdown).
Include ONLY items that actually contain a deadline or important academic date/task.
If the email does not contain any deadlines, return an empty array: []

Format of each array item:
{
  "email_index": 1,
  "summary": "Course name/code and concise 1-sentence task summary in ${langLabel}",
  "deadline_display": "DD.MM.YYYY, HH:mm or DD.MM.YYYY (or \\"\\" if exact date is not specified)",
  "deadline_date": "YYYY-MM-DD (or null if exact date cannot be determined)",
  "deliverable": "What exactly to submit and where in ${langLabel} (concisely)",
  "priority": "HIGH or MEDIUM"
}`;
}

export function buildEmailImagePrompt(
  targetLanguage: AppLanguage = 'en',
  todayStr: string = getTodayIso()
): string {
  const langLabel = formatTargetLanguageLabel(targetLanguage);
  return `You are a personal university student assistant. Today's date: ${todayStr}.
Analyze the provided email screenshot or image and find deadlines, assignments, exam/quiz/lab dates, or important submissions.
Emails may be forwarded from Outlook/LMS, so look for the real sender and core task in the screenshot.
If the same event appears multiple times (e.g., FW:/RE:), include it only ONCE.

STRICT RULES:
- Write "summary" and "deliverable" ONLY in ${langLabel}, regardless of the email's language or any other language.
- Do NOT translate course names or course codes (keep original names and codes such as CMPE 101, MATH 102, etc.).
- NEVER invent, guess, or assume a missing date (never default to today's date). If an exact calendar date cannot be determined from the screenshot, set "deadline_date": null and "deadline_display": "".
- For "priority", use ONLY "HIGH" or "MEDIUM".

Return the response STRICTLY as a JSON array (no extra text or markdown).
Include ONLY items that actually contain a deadline or important academic date/task.
If the image does not contain any deadlines, return an empty array: []

Format of each array item:
{
  "email_index": 1,
  "summary": "Course name/code and concise 1-sentence task summary in ${langLabel}",
  "deadline_display": "DD.MM.YYYY, HH:mm or DD.MM.YYYY (or \\"\\" if exact date is not specified)",
  "deadline_date": "YYYY-MM-DD (or null if exact date cannot be determined)",
  "deliverable": "What exactly to submit and where in ${langLabel} (concisely)",
  "priority": "HIGH or MEDIUM"
}`;
}

export function parseAiEmailJsonList(rawText: string): ParsedEmailDeadline[] | null {
  const cleaned = stripCodeFences(rawText);
  const match = /\[[\s\S]*\]/.exec(cleaned);
  if (!match) return null;

  try {
    const arr = JSON.parse(match[0]);
    if (!Array.isArray(arr)) return null;
    const list: ParsedEmailDeadline[] = [];
    for (let i = 0; i < arr.length; i++) {
      const item = arr[i];
      if (typeof item !== 'object' || item === null) continue;
      const obj = item as Record<string, unknown>;
      const rawDate = optCleanString(obj, 'deadline_date') || null;
      const emailIndexRaw = Number(obj.email_index ?? i + 1);
      list.push({
        emailIndex: Number.isFinite(emailIndexRaw) ? Math.trunc(emailIndexRaw) : i + 1,
        summary: optCleanString(obj, 'summary'),
        deadlineDisplay: optCleanString(obj, 'deadline_display'),
        deadlineDate: rawDate,
        deliverable: optCleanString(obj, 'deliverable'),
        priority: normalizePriority(optCleanString(obj, 'priority') || 'MEDIUM'),
      });
    }
    return list;
  } catch {
    return null;
  }
}

export function buildSchedulePrompt(targetLanguage: AppLanguage = 'en'): string {
  const langLabel = formatTargetLanguageLabel(targetLanguage);
  return `Recognize the academic class schedule from the provided image or PDF document.
Extract all classes by day of the week.
Day of week mapping (dayOfWeek):
1 - Monday
2 - Tuesday
3 - Wednesday
4 - Thursday
5 - Friday
6 - Saturday
7 - Sunday

RULES:
- Do NOT translate course names, course codes, or room codes; keep them exactly as written in the document.
- Write any descriptive notes or labels (only if needed) ONLY in ${langLabel}, regardless of the document language.
- If classroom or time is not specified, fill in what is available or leave an empty string "".

Return the response STRICTLY as a JSON array of objects (no extra text or markdown):
[
  {
    "dayOfWeek": 1,
    "subject": "Course name or code",
    "time": "09:00 - 10:30",
    "classroom": "Room 402"
  }
]`;
}

export function buildSyllabusPrompt(
  targetLanguage: AppLanguage = 'en',
  todayStr: string = getTodayIso()
): string {
  const langLabel = formatTargetLanguageLabel(targetLanguage);
  return `You are an accurate academic syllabus extractor. Today's date is ${todayStr}.
Analyze ONLY the provided syllabus document (PDF or image) and extract factual details.

STRICT RULES:
1. NEVER invent, guess, or assume missing facts. If a field is NOT explicitly written in the file, leave it empty ("") or null (or [] for lists).
2. Do NOT infer default weeks (like 14), default attendance percentages (like 70%), or exact calendar dates if they are not explicitly written in the document.
3. Write "attendance_rule_text", "deliverable", "title", and "grade_components[].name" ONLY in ${langLabel}, regardless of the syllabus language. Do NOT translate course names or course codes in "subject_name" — keep original course names and codes.
4. For EVERY extracted value or list item, copy a short EXACT verbatim quote from the syllabus into the matching quote field (in the syllabus's original language, NOT translated). If the field is empty/null, leave its quote as "".
5. Do NOT extract weekly lecture topics, weekly schedule items, readings, homework, quizzes, projects, or routine assignments into "deadlines". Include in "deadlines" ONLY exams (e.g., Midterm, Final, Makeup/Resit Exam) that have an EXACT calendar date explicitly written in the syllabus ("YYYY-MM-DD"). If an exam has no exact calendar date, omit it completely (or set "deadlines": [] if none exist). NEVER invent or guess dates.
6. For "priority", use ONLY "HIGH" or "MEDIUM".

Return STRICTLY one JSON object (no markdown or commentary) in this exact schema:
{
  "subject_name": "Course code and/or title, or \\"\\"",
  "subject_quote": "Exact short quote from syllabus or \\"\\"",
  "weeks": null,
  "weeks_quote": "Exact short quote or \\"\\"",
  "hours_per_week": null,
  "hours_quote": "Exact short quote or \\"\\"",
  "min_attendance_percent": null,
  "attendance_rule_text": "Exact attendance rule summary in ${langLabel} if present, else \\"\\"",
  "attendance_quote": "Exact short quote or \\"\\"",
  "grade_components": [
    {
      "name": "Component name in ${langLabel}",
      "weight_percent": 30,
      "quote": "Exact short quote"
    }
  ],
  "deadlines": [
    {
      "title": "Exam title in ${langLabel} (only if an exact calendar date is stated)",
      "deliverable": "Exam format or details in ${langLabel} (or \\"\\")",
      "date": "YYYY-MM-DD",
      "date_display": "DD.MM.YYYY",
      "priority": "HIGH or MEDIUM",
      "quote": "Exact short quote"
    }
  ]
}`;
}

function stripCodeFences(rawText: string): string {
  return rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '');
}

function optCleanString(obj: Record<string, unknown>, key: string): string {
  const val = obj[key];
  if (val === null || val === undefined) return '';
  const str = String(val).trim();
  return str.toLowerCase() === 'null' ? '' : str;
}

function optNullableNumber(obj: Record<string, unknown>, key: string): number | null {
  const val = obj[key];
  if (val === null || val === undefined) return null;
  let num: number;
  if (typeof val === 'number') {
    num = val;
  } else if (typeof val === 'string') {
    const cleaned = val.trim().replace('%', '').replace(',', '.');
    if (!cleaned) return null;
    num = Number(cleaned);
  } else {
    return null;
  }
  return Number.isFinite(num) ? num : null;
}

function optNullablePositiveInt(obj: Record<string, unknown>, key: string): number | null {
  const d = optNullableNumber(obj, key);
  if (d === null) return null;
  const i = Math.trunc(d);
  return i > 0 ? i : null;
}

export function parseScheduleJsonList(rawText: string): Array<Omit<ScheduleItem, 'id'>> | null {
  const cleaned = stripCodeFences(rawText);
  const match = /\[[\s\S]*\]/.exec(cleaned);
  if (!match) return null;

  try {
    const arr = JSON.parse(match[0]);
    if (!Array.isArray(arr)) return null;
    const list: Array<Omit<ScheduleItem, 'id'>> = [];
    for (const item of arr) {
      if (typeof item !== 'object' || item === null) continue;
      const obj = item as Record<string, unknown>;
      const rawDay = Number(obj.dayOfWeek ?? 1);
      const dayOfWeek = Math.min(7, Math.max(1, Number.isFinite(rawDay) ? Math.trunc(rawDay) : 1));
      const subject = optCleanString(obj, 'subject');
      const time = optCleanString(obj, 'time');
      const classroom = optCleanString(obj, 'classroom');
      if (subject) {
        list.push({ dayOfWeek, subject, time, classroom });
      }
    }
    return list;
  } catch {
    return null;
  }
}

export function parseSyllabusJson(rawText: string): ParsedSyllabus | null {
  const cleaned = stripCodeFences(rawText);
  const match = /\{[\s\S]*\}/.exec(cleaned);
  if (!match) return null;

  try {
    const raw = JSON.parse(match[0]);
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
    const obj = raw as Record<string, unknown>;

    const subjectName = optCleanString(obj, 'subject_name');
    const subjectQuote = optCleanString(obj, 'subject_quote');
    const weeks = optNullablePositiveInt(obj, 'weeks');
    const weeksQuote = optCleanString(obj, 'weeks_quote');
    const rawHours = optNullableNumber(obj, 'hours_per_week');
    const hoursPerWeek = rawHours !== null && rawHours > 0 ? rawHours : null;
    const hoursQuote = optCleanString(obj, 'hours_quote');

    const rawMinAtt = optNullableNumber(obj, 'min_attendance_percent');
    const minAttendancePercent =
      rawMinAtt !== null && rawMinAtt >= 0 && rawMinAtt <= 100 ? rawMinAtt : null;
    const attendanceRuleText = optCleanString(obj, 'attendance_rule_text');
    const attendanceQuote = optCleanString(obj, 'attendance_quote');

    const gradeComponents: SyllabusGradeComponentItem[] = [];
    if (Array.isArray(obj.grade_components)) {
      for (const rawComp of obj.grade_components) {
        if (typeof rawComp !== 'object' || rawComp === null) continue;
        const cObj = rawComp as Record<string, unknown>;
        const name = optCleanString(cObj, 'name');
        if (!name) continue;
        const w = optNullableNumber(cObj, 'weight_percent');
        const weightPercent = w !== null && w >= 0 && w <= 100 ? w : null;
        const quote = optCleanString(cObj, 'quote');
        gradeComponents.push({ name, weightPercent, quote });
      }
    }

    const deadlines: SyllabusDeadlineItem[] = [];
    if (Array.isArray(obj.deadlines)) {
      for (const rawDl of obj.deadlines) {
        if (typeof rawDl !== 'object' || rawDl === null) continue;
        const dObj = rawDl as Record<string, unknown>;
        const title = optCleanString(dObj, 'title');
        if (!title) continue;
        const deliverable = optCleanString(dObj, 'deliverable');
        const date = optCleanString(dObj, 'date') || null;
        const dateDisplay = optCleanString(dObj, 'date_display');
        const priority = normalizePriority(optCleanString(dObj, 'priority'));
        const quote = optCleanString(dObj, 'quote');
        deadlines.push({ title, deliverable, date, dateDisplay, priority, quote });
      }
    }

    return {
      subjectName,
      subjectQuote,
      weeks,
      weeksQuote,
      hoursPerWeek,
      hoursQuote,
      minAttendancePercent,
      attendanceRuleText,
      attendanceQuote,
      gradeComponents,
      deadlines,
    };
  } catch {
    return null;
  }
}

async function callGeminiParts(
  parts: Array<Record<string, unknown>>,
  rawKeys: string
): Promise<string> {
  const keys = rawKeys
    .split(/[,\n;]/)
    .map((k) => k.trim())
    .filter(Boolean);

  if (keys.length === 0) {
    throw new GeminiError('NO_KEYS', 'No Gemini API keys configured');
  }

  const body = JSON.stringify({
    contents: [{ parts }],
  });

  const exhaustedKeys = new Set<number>();
  const maxAttempts = Math.max(3, keys.length * 2);

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (exhaustedKeys.size >= keys.length) {
      throw new GeminiError('QUOTA_EXHAUSTED', 'All Gemini keys exhausted', {
        keyCount: keys.length,
      });
    }

    while (exhaustedKeys.has(currentKeyIdx % keys.length)) {
      currentKeyIdx = (currentKeyIdx + 1) % keys.length;
    }
    const idx = currentKeyIdx % keys.length;
    const apiKey = keys[idx];
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new GeminiError('NETWORK', msg, { detail: msg });
    }

    const responseText = await response.text();
    const code = response.status;

    if (
      code === 429 ||
      responseText.toUpperCase().includes('RESOURCE_EXHAUSTED') ||
      responseText.includes('429')
    ) {
      exhaustedKeys.add(idx);
      if (exhaustedKeys.size >= keys.length) {
        throw new GeminiError('QUOTA_EXHAUSTED', 'All Gemini keys exhausted', {
          keyCount: keys.length,
        });
      }
      if (keys.length > 1) {
        currentKeyIdx = (idx + 1) % keys.length;
      }
      await sleep(1000);
      continue;
    }

    if (code === 503 || responseText.toUpperCase().includes('UNAVAILABLE')) {
      await sleep(3000 * (attempt + 1));
      continue;
    }

    if (!response.ok) {
      throw new GeminiError('API_ERROR', `Gemini API error ${code}`, {
        httpStatus: code,
        detail: responseText.slice(0, 200),
      });
    }

    try {
      const json = JSON.parse(responseText) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{ text?: string }>;
          };
        }>;
      };
      return json.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    } catch {
      throw new GeminiError('INVALID_JSON', 'Invalid Gemini response payload', {
        detail: responseText.slice(0, 150),
      });
    }
  }

  throw new GeminiError('MAX_ATTEMPTS', 'Exceeded max attempts');
}

async function callGeminiWithDocument(
  promptText: string,
  base64Data: string,
  mimeType: string,
  rawKeys: string
): Promise<string> {
  return callGeminiParts(
    [
      { text: promptText },
      {
        inlineData: {
          mimeType,
          data: base64Data,
        },
      },
    ],
    rawKeys
  );
}

export async function analyzeEmailBatch(
  candidates: EmailCandidateInput[],
  rawKeys: string,
  targetLanguage: AppLanguage = 'en'
): Promise<ParsedEmailDeadline[]> {
  if (candidates.length === 0) return [];
  const text = await callGeminiParts(
    [{ text: buildEmailBatchPrompt(candidates, targetLanguage) }],
    rawKeys
  );
  const parsed = parseAiEmailJsonList(text);
  if (!parsed) {
    throw new GeminiError('INVALID_JSON', 'Invalid email JSON', {
      detail: text.slice(0, 150),
    });
  }
  return parsed;
}

export async function analyzeEmailText(
  params: { subject?: string; sender?: string; body: string },
  rawKeys: string,
  targetLanguage: AppLanguage = 'en'
): Promise<ParsedEmailDeadline[]> {
  const text = await callGeminiParts(
    [{ text: buildEmailTextPrompt(params, targetLanguage) }],
    rawKeys
  );
  const parsed = parseAiEmailJsonList(text);
  if (!parsed) {
    throw new GeminiError('INVALID_JSON', 'Invalid email JSON', {
      detail: text.slice(0, 150),
    });
  }
  return parsed;
}

export async function analyzeEmailImageFile(
  file: File,
  rawKeys: string,
  targetLanguage: AppLanguage = 'en'
): Promise<ParsedEmailDeadline[]> {
  const mimeType = inferDocumentMimeType(file, 'image/jpeg');
  const base64Data = await fileToBase64(file);
  const text = await callGeminiWithDocument(
    buildEmailImagePrompt(targetLanguage),
    base64Data,
    mimeType,
    rawKeys
  );
  const parsed = parseAiEmailJsonList(text);
  if (!parsed) {
    throw new GeminiError('INVALID_JSON', 'Invalid email JSON', {
      detail: text.slice(0, 150),
    });
  }
  return parsed;
}

export async function recognizeScheduleFromFile(
  file: File,
  rawKeys: string,
  targetLanguage: AppLanguage = 'en'
): Promise<Array<Omit<ScheduleItem, 'id'>>> {
  const mimeType = inferDocumentMimeType(file, 'image/jpeg');
  const base64Data = await fileToBase64(file);
  const text = await callGeminiWithDocument(
    buildSchedulePrompt(targetLanguage),
    base64Data,
    mimeType,
    rawKeys
  );
  const parsed = parseScheduleJsonList(text);
  if (!parsed) {
    throw new GeminiError('INVALID_JSON', 'Invalid schedule JSON', {
      detail: text.slice(0, 150),
    });
  }
  return parsed;
}

export async function analyzeSyllabusFile(
  file: File,
  rawKeys: string,
  targetLanguage: AppLanguage = 'en'
): Promise<ParsedSyllabus> {
  const mimeType = inferDocumentMimeType(file, 'application/pdf');
  const base64Data = await fileToBase64(file);
  const text = await callGeminiWithDocument(
    buildSyllabusPrompt(targetLanguage),
    base64Data,
    mimeType,
    rawKeys
  );
  const parsed = parseSyllabusJson(text);
  if (!parsed) {
    throw new GeminiError('INVALID_JSON', 'Invalid syllabus JSON', {
      detail: text.slice(0, 150),
    });
  }
  return parsed;
}

export function parseApiKeys(rawKeys: string): string[] {
  return rawKeys
    .split(/[,\n;]/)
    .map((k) => k.trim())
    .filter(Boolean);
}

export function buildBrainDumpPrompt(
  rawText: string,
  todayStr: string = getTodayIso()
): string {
  return `You are a careful personal task organizer. Today's date is ${todayStr}.
The user wrote or dictated the unstructured text below ("brain dump").
Split it into concrete, distinct tasks/reminders.

STRICT RULES:
1. NEVER invent, add, or assume tasks, details, dates, or deadlines that the user did NOT mention.
2. Keep each task's "title" and "date" in the EXACT same language as the user's input text (do NOT translate them).
3. Assign "category" strictly to ONE of these 5 codes:
   - "SHOPPING": groceries, buying items, pharmacy, shopping lists
   - "HOME": household chores, cleaning, bills, repairs, errands at home
   - "STUDY": classes, homework, exams, university tasks, reading, projects
   - "PETS": pet food, vet, walking, pet care
   - "OTHER": anything that does not clearly fit the 4 categories above
4. For "date": preserve ONLY the date or time phrase explicitly mentioned for that task (for example: "tomorrow", "Friday", "30.11", "завтра вечером"). If no date/time was mentioned for that task, set "date": "". NEVER guess or default to today's date.
5. For "urgency": set "URGENT" ONLY if the user explicitly indicates urgency or high priority (e.g., urgent, asap, immediately, срочно, обязательно сегодня, acil, !!!). Otherwise set "NORMAL".
6. If the input contains no actionable tasks, return an empty array: []

User text:
${rawText}

Return STRICTLY a JSON array (no markdown or commentary):
[
  {
    "title": "Concise task in the user's original language",
    "category": "SHOPPING|HOME|STUDY|PETS|OTHER",
    "date": "Mentioned date/time or \\"\\"",
    "urgency": "URGENT|NORMAL"
  }
]`;
}

export function parseBrainDumpJsonList(rawText: string): BrainDumpItem[] | null {
  const cleaned = stripCodeFences(rawText);
  const match = /\[[\s\S]*\]/.exec(cleaned);
  if (!match) return null;

  try {
    const arr = JSON.parse(match[0]);
    if (!Array.isArray(arr)) return null;
    const list: BrainDumpItem[] = [];
    for (const item of arr) {
      if (typeof item !== 'object' || item === null) continue;
      const obj = item as Record<string, unknown>;
      const title = optCleanString(obj, 'title');
      if (!title) continue;
      list.push({
        title,
        category: normalizePlanCategory(optCleanString(obj, 'category')),
        date: optCleanString(obj, 'date'),
        urgency: normalizePlanUrgency(optCleanString(obj, 'urgency')),
      });
    }
    return list;
  } catch {
    return null;
  }
}

// Single request per button click (switches keys on 429 without looping/waiting; 1 retry on 503)
export async function organizeBrainDumpWithAi(
  rawText: string,
  rawKeys: string
): Promise<BrainDumpItem[]> {
  if (rawText.length > BRAIN_DUMP_MAX_LENGTH) {
    throw new GeminiError('TOO_LONG', `Text exceeds ${BRAIN_DUMP_MAX_LENGTH} characters`);
  }

  const keys = parseApiKeys(rawKeys);
  if (keys.length === 0) {
    throw new GeminiError('NO_KEYS', 'No Gemini API keys configured');
  }

  const prompt = buildBrainDumpPrompt(rawText);
  const body = JSON.stringify({
    contents: [{ parts: [{ text: prompt }] }],
  });

  const exhaustedKeys = new Set<number>();
  let retried503 = false;
  const maxAttempts = keys.length + 1;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (exhaustedKeys.size >= keys.length) {
      throw new GeminiError('QUOTA_EXHAUSTED', 'All Gemini keys exhausted', {
        keyCount: keys.length,
      });
    }

    while (exhaustedKeys.has(currentKeyIdx % keys.length)) {
      currentKeyIdx = (currentKeyIdx + 1) % keys.length;
    }
    const idx = currentKeyIdx % keys.length;
    const apiKey = keys[idx];
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new GeminiError('NETWORK', msg, { detail: msg });
    }

    const responseText = await response.text();
    const code = response.status;

    if (code === 429 || responseText.toUpperCase().includes('RESOURCE_EXHAUSTED')) {
      exhaustedKeys.add(idx);
      if (exhaustedKeys.size >= keys.length) {
        throw new GeminiError('QUOTA_EXHAUSTED', 'All Gemini keys exhausted', {
          keyCount: keys.length,
        });
      }
      currentKeyIdx = (idx + 1) % keys.length;
      continue;
    }

    if ((code === 503 || responseText.toUpperCase().includes('UNAVAILABLE')) && !retried503) {
      retried503 = true;
      await sleep(1500);
      continue;
    }

    if (!response.ok) {
      throw new GeminiError('API_ERROR', `Gemini API error ${code}`, {
        httpStatus: code,
        detail: responseText.slice(0, 200),
      });
    }

    let text = '';
    try {
      const json = JSON.parse(responseText) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      text = json.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    } catch {
      throw new GeminiError('INVALID_JSON', 'Invalid Gemini response payload', {
        detail: responseText.slice(0, 150),
      });
    }

    const parsed = parseBrainDumpJsonList(text);
    if (!parsed) {
      throw new GeminiError('INVALID_JSON', 'Invalid brain dump JSON', {
        detail: text.slice(0, 150),
      });
    }
    return parsed;
  }

  if (exhaustedKeys.size >= keys.length) {
    throw new GeminiError('QUOTA_EXHAUSTED', 'All Gemini keys exhausted', {
      keyCount: keys.length,
    });
  }
  throw new GeminiError('MAX_ATTEMPTS', 'Exceeded maximum attempts to organize notes');
}

export function classifyKeyCheckResponse(code: number, body: string): GeminiKeyCheckStatus {
  const upper = body.toUpperCase();
  if (code >= 200 && code <= 299) return 'VALID';
  if (code === 429 || upper.includes('RESOURCE_EXHAUSTED')) return 'QUOTA_EXHAUSTED';
  if (
    code === 400 ||
    code === 401 ||
    code === 403 ||
    upper.includes('API_KEY_INVALID') ||
    upper.includes('PERMISSION_DENIED')
  ) {
    return 'INVALID_KEY';
  }
  return 'API_ERROR';
}

export async function testGeminiApiKeys(rawKeys: string): Promise<GeminiConnectionCheckResult> {
  const keys = parseApiKeys(rawKeys);
  if (keys.length === 0) {
    return { overall: 'SKIPPED', validCount: 0, totalCount: 0, reason: 'SKIPPED' };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { overall: 'FAILED', validCount: 0, totalCount: keys.length, reason: 'NO_NETWORK' };
  }

  const statuses: GeminiKeyCheckStatus[] = [];
  for (const apiKey of keys) {
    try {
      const response = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1',
        {
          method: 'GET',
          headers: { 'x-goog-api-key': apiKey },
        }
      );
      const body = await response.text();
      statuses.push(classifyKeyCheckResponse(response.status, body));
    } catch {
      statuses.push('NETWORK_ERROR');
    }
  }

  const total = keys.length;
  const validCount = statuses.filter((s) => s === 'VALID').length;
  const quotaCount = statuses.filter((s) => s === 'QUOTA_EXHAUSTED').length;
  const invalidCount = statuses.filter((s) => s === 'INVALID_KEY').length;
  const networkCount = statuses.filter((s) => s === 'NETWORK_ERROR').length;

  if (validCount === total) {
    return {
      overall: 'CONNECTED',
      validCount,
      totalCount: total,
      reason: total === 1 ? 'OK_SINGLE' : 'OK_MULTI',
    };
  }
  if (validCount > 0) {
    return { overall: 'PARTIAL', validCount, totalCount: total, reason: 'PARTIAL' };
  }
  if (invalidCount === total) {
    return { overall: 'FAILED', validCount: 0, totalCount: total, reason: 'INVALID' };
  }
  if (quotaCount > 0) {
    return { overall: 'FAILED', validCount: 0, totalCount: total, reason: 'QUOTA' };
  }
  if (networkCount > 0) {
    return { overall: 'FAILED', validCount: 0, totalCount: total, reason: 'NO_NETWORK' };
  }
  return { overall: 'FAILED', validCount: 0, totalCount: total, reason: 'API_ERROR' };
}
