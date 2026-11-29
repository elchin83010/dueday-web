import { cleanHtmlToText, stripEmailFooter } from './emlParser';

export const GMAIL_CLIENT_ID =
  '1037871043153-9sca6vv99jutdee8d98scke922fv4pkf.apps.googleusercontent.com';
export const GMAIL_READONLY_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';

const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';
export const GMAIL_LOOKBACK_DAYS = 14;
export const MAX_EMAILS_PER_CHECK = 40;
export const MAX_CANDIDATES_PER_BATCH = 10;
export const GEMINI_BATCH_DELAY_MS = 1500;
const GMAIL_FETCH_CONCURRENCY = 5;
const GMAIL_FETCH_PAUSE_MS = 150;
const MAX_BODY_LENGTH = 2500;

// Exact keyword lists from Android MailChecker.kt
const EXACT_KEYWORDS = [
  'deadline', 'deadlines', 'due', 'exam', 'exams', 'midterm', 'final',
  'quiz', 'quizzes', 'assignment', 'assignments', 'homework', 'hw',
  'lab', 'labs', 'project', 'projects', 'submit', 'submission',
  'schedule', 'grade', 'grades', 'syllabus',
  'vize', 'ders', 'duyuru',
];

const PREFIX_KEYWORDS = [
  'дедлайн', 'сдач', 'сдать', 'экзамен', 'зачёт', 'зачет',
  'тест', 'лаба', 'лабораторн', 'проект', 'домашн', 'расписан',
  'ödev', 'odev', 'sınav', 'sinav', 'teslim', 'proje',
];

const SPAM_KEYWORDS = [
  'linkedin.com', 'vk.com', 'facebookmail.com', 'steam', 'twitch',
  'spotify', 'aliexpress', 'epic games', 'delivery', 'noreply@youtube',
  'скидк', 'промокод', 'акция', 'unsubscribe', 'отписаться',
];

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const KEYWORD_PATTERN = new RegExp(
  EXACT_KEYWORDS.map((kw) => `(?<!\\p{L})${escapeRegex(kw)}(?!\\p{L})`).join('|') +
    '|' +
    PREFIX_KEYWORDS.map((kw) => `(?<!\\p{L})${escapeRegex(kw)}\\p{L}*`).join('|'),
  'iu'
);

export function isSpamEmail(sender: string, subject: string): boolean {
  const text = `${sender} ${subject}`.toLowerCase();
  return SPAM_KEYWORDS.some((kw) => text.includes(kw));
}

export function hasDeadlineKeywords(subject: string, body: string): boolean {
  const cleanText = `${subject}\n${body}`
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\u0130/g, 'i')
    .toLowerCase();
  return KEYWORD_PATTERN.test(cleanText);
}

export interface GmailEmailCandidate {
  id: string;
  gmailId: string;
  subject: string;
  sender: string;
  body: string;
}

export interface GmailFetchResult {
  totalMatchedInWindow: number;
  skippedAlreadyProcessed: number;
  newlyInspected: number;
  nonCandidateIds: string[];
  candidates: GmailEmailCandidate[];
}

export function getCandidateProcessedIds(candidate: Pick<GmailEmailCandidate, 'id' | 'gmailId'>): string[] {
  const ids = new Set<string>();
  if (candidate.gmailId.trim()) ids.add(`gmail:${candidate.gmailId.trim()}`);
  if (candidate.id.trim()) ids.add(candidate.id.trim());
  return Array.from(ids);
}

export function splitIntoBatches<T>(items: readonly T[], batchSize: number): T[][] {
  const safeSize = Math.max(1, Math.floor(batchSize));
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += safeSize) {
    result.push(items.slice(i, i + safeSize));
  }
  return result;
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface BatchedEmailAnalysisItem<TResult> {
  parsed: TResult;
  candidate: GmailEmailCandidate;
}

export async function runBatchedGeminiEmailAnalysis<TResult extends { emailIndex: number }>(params: {
  candidates: readonly GmailEmailCandidate[];
  analyzeBatch: (batch: GmailEmailCandidate[]) => Promise<TResult[]>;
  onBatchSucceeded: (processedIds: string[]) => Promise<void>;
  onBatchProgress?: (batchIndex: number, totalBatches: number) => void;
  batchSize?: number;
  delayBetweenBatchesMs?: number;
  sleep?: (ms: number) => Promise<void>;
}): Promise<{
  items: Array<BatchedEmailAnalysisItem<TResult>>;
  processedBatches: number;
  totalBatches: number;
  failedError: unknown | null;
}> {
  const batchSize = params.batchSize ?? MAX_CANDIDATES_PER_BATCH;
  const delayMs = params.delayBetweenBatchesMs ?? GEMINI_BATCH_DELAY_MS;
  const sleep = params.sleep ?? sleepMs;
  const batches = splitIntoBatches(params.candidates, batchSize);
  const items: Array<BatchedEmailAnalysisItem<TResult>> = [];
  let processedBatches = 0;

  for (let i = 0; i < batches.length; i++) {
    if (i > 0 && delayMs > 0) {
      await sleep(delayMs);
    }
    const batch = batches[i];
    params.onBatchProgress?.(i + 1, batches.length);

    try {
      // If analyzeBatch throws (429 / network / JSON error), do NOT mark this batch processed!
      const parsedList = await params.analyzeBatch(batch);

      const idsToMark = batch.flatMap((c) => getCandidateProcessedIds(c));
      await params.onBatchSucceeded(idsToMark);
      processedBatches += 1;

      for (const parsed of parsedList) {
        const idx = Math.min(batch.length - 1, Math.max(0, parsed.emailIndex - 1));
        items.push({ parsed, candidate: batch[idx] });
      }
    } catch (err) {
      if (processedBatches === 0) {
        throw err;
      }
      return {
        items,
        processedBatches,
        totalBatches: batches.length,
        failedError: err,
      };
    }
  }

  return {
    items,
    processedBatches,
    totalBatches: batches.length,
    failedError: null,
  };
}

export class GmailError extends Error {
  readonly code: 'GIS_LOAD_FAILED' | 'AUTH_CANCELLED' | 'AUTH_FAILED' | 'API_ERROR' | 'NETWORK';
  readonly httpStatus?: number;
  readonly detail?: string;

  constructor(
    code: GmailError['code'],
    message: string,
    extra?: { httpStatus?: number; detail?: string }
  ) {
    super(message);
    this.code = code;
    this.httpStatus = extra?.httpStatus;
    this.detail = extra?.detail;
  }
}

// Token is kept strictly in JS memory — NEVER persisted to localStorage, IndexedDB, or backups.
let inMemoryAccessToken: string | null = null;
let inMemoryTokenExpiresAt = 0;

export function hasValidGmailMemoryToken(): boolean {
  return Boolean(inMemoryAccessToken && Date.now() < inMemoryTokenExpiresAt - 60_000);
}

export function clearGmailMemoryToken(): void {
  inMemoryAccessToken = null;
  inMemoryTokenExpiresAt = 0;
}

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleIdentityGlobal {
  accounts?: {
    oauth2?: {
      initTokenClient: (config: {
        client_id: string;
        scope: string;
        callback: (response: GisTokenResponse) => void;
        error_callback?: (error: { type?: string; message?: string }) => void;
      }) => GisTokenClient;
    };
  };
}

let gisLoadPromise: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  const g = (window as unknown as { google?: GoogleIdentityGlobal }).google;
  if (g?.accounts?.oauth2?.initTokenClient) {
    return Promise.resolve();
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GIS_SCRIPT_URL}"]`
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          gisLoadPromise = null;
          reject(new GmailError('GIS_LOAD_FAILED', 'Failed to load Google Identity Services'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      script.remove();
      reject(new GmailError('GIS_LOAD_FAILED', 'Failed to load Google Identity Services'));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

export async function requestGmailAccessToken(forceConsent = false): Promise<string> {
  if (!forceConsent && hasValidGmailMemoryToken() && inMemoryAccessToken) {
    return inMemoryAccessToken;
  }

  await loadGoogleIdentityScript();

  const g = (window as unknown as { google?: GoogleIdentityGlobal }).google;
  const initTokenClient = g?.accounts?.oauth2?.initTokenClient;
  if (!initTokenClient) {
    throw new GmailError('GIS_LOAD_FAILED', 'Google Identity Services unavailable');
  }

  return new Promise<string>((resolve, reject) => {
    const client = initTokenClient({
      client_id: GMAIL_CLIENT_ID,
      scope: GMAIL_READONLY_SCOPE,
      callback: (response) => {
        if (response.error) {
          if (response.error === 'access_denied') {
            reject(new GmailError('AUTH_CANCELLED', 'Authorization cancelled'));
          } else {
            reject(
              new GmailError(
                'AUTH_FAILED',
                response.error_description || response.error,
                { detail: response.error_description || response.error }
              )
            );
          }
          return;
        }
        if (!response.access_token) {
          reject(new GmailError('AUTH_FAILED', 'No access token returned'));
          return;
        }
        const expiresSec = Number(response.expires_in ?? 3500);
        inMemoryAccessToken = response.access_token;
        inMemoryTokenExpiresAt = Date.now() + Math.max(60, expiresSec) * 1000;
        resolve(response.access_token);
      },
      error_callback: (err) => {
        if (err?.type === 'popup_closed') {
          reject(new GmailError('AUTH_CANCELLED', 'Sign-in popup closed'));
        } else {
          reject(
            new GmailError('AUTH_FAILED', err?.message || err?.type || 'OAuth error', {
              detail: err?.message || err?.type,
            })
          );
        }
      },
    });

    client.requestAccessToken({ prompt: forceConsent ? 'select_account' : '' });
  });
}

interface GmailMessageHeader {
  name?: string;
  value?: string;
}

interface GmailMessagePart {
  mimeType?: string;
  filename?: string;
  headers?: GmailMessageHeader[];
  body?: { data?: string; size?: number };
  parts?: GmailMessagePart[];
}

interface GmailMessagePayload extends GmailMessagePart {
  headers?: GmailMessageHeader[];
}

interface GmailMessageResponse {
  id: string;
  payload?: GmailMessagePayload;
  snippet?: string;
}

function decodeBase64UrlUtf8(data: string): string {
  const base64 = data.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  try {
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}

function collectGmailBodyParts(
  part: GmailMessagePart | undefined,
  plainParts: string[],
  htmlParts: string[],
  depth = 0
): void {
  if (!part || depth > 8) return;

  // Skip attachments (exact parity with Android MailChecker.kt)
  if (part.filename && part.filename.trim() !== '') return;
  const disposition = (
    part.headers?.find((h) => h.name?.toLowerCase() === 'content-disposition')?.value ?? ''
  ).toLowerCase();
  if (disposition.includes('attachment')) return;

  const mime = (part.mimeType ?? '').toLowerCase();
  if (mime === 'text/plain' && part.body?.data) {
    const text = decodeBase64UrlUtf8(part.body.data);
    if (text) plainParts.push(text);
  } else if (mime === 'text/html' && part.body?.data) {
    const html = decodeBase64UrlUtf8(part.body.data);
    if (html) htmlParts.push(html);
  } else if (Array.isArray(part.parts)) {
    for (const child of part.parts) {
      collectGmailBodyParts(child, plainParts, htmlParts, depth + 1);
    }
  }
}

export function extractGmailMessageBody(msg: GmailMessageResponse): string {
  const plainParts: string[] = [];
  const htmlParts: string[] = [];
  collectGmailBodyParts(msg.payload, plainParts, htmlParts);

  if (plainParts.length > 0) {
    const combined = plainParts.join('\n').replace(/\s+/g, ' ').trim();
    const cleaned = stripEmailFooter(combined);
    if (cleaned) return cleaned.slice(0, MAX_BODY_LENGTH);
  }

  if (htmlParts.length > 0) {
    const combined = htmlParts.join('\n');
    const cleaned = stripEmailFooter(cleanHtmlToText(combined));
    if (cleaned) return cleaned.slice(0, MAX_BODY_LENGTH);
  }

  return stripEmailFooter((msg.snippet ?? '').trim()).slice(0, MAX_BODY_LENGTH);
}

function getHeader(headers: GmailMessageHeader[] | undefined, name: string): string {
  const lower = name.toLowerCase();
  return headers?.find((h) => h.name?.toLowerCase() === lower)?.value?.trim() ?? '';
}

async function gmailGetJson<T>(pathAndQuery: string, accessToken: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${GMAIL_API_BASE}${pathAndQuery}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new GmailError('NETWORK', msg, { detail: msg });
  }

  if (response.status === 401) {
    clearGmailMemoryToken();
  }

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new GmailError('API_ERROR', `Gmail API error (${response.status})`, {
      httpStatus: response.status,
      detail: text.slice(0, 200),
    });
  }

  return (await response.json()) as T;
}

// Strictly READ-ONLY: lists read AND unread emails from the last 14 days (up to 40),
// skips already processed IDs before fetching full bodies, throttles Gmail API requests,
// applies Android spam/keyword filters, and NEVER modifies labels or read state.
export async function fetchRecentGmailCandidates(
  accessToken: string,
  processedIds: ReadonlySet<string>,
  fallbacks: { noSubject: string; unknownSender: string }
): Promise<GmailFetchResult> {
  const query = encodeURIComponent(`newer_than:${GMAIL_LOOKBACK_DAYS}d`);
  const listData = await gmailGetJson<{
    messages?: Array<{ id: string }>;
  }>(`/messages?q=${query}&maxResults=${MAX_EMAILS_PER_CHECK}`, accessToken);

  const refs = listData.messages ?? [];
  if (refs.length === 0) {
    return {
      totalMatchedInWindow: 0,
      skippedAlreadyProcessed: 0,
      newlyInspected: 0,
      nonCandidateIds: [],
      candidates: [],
    };
  }

  let skippedAlreadyProcessed = 0;
  const refsToFetch: Array<{ id: string }> = [];
  for (const ref of refs) {
    if (processedIds.has(ref.id) || processedIds.has(`gmail:${ref.id}`)) {
      skippedAlreadyProcessed += 1;
    } else {
      refsToFetch.push(ref);
    }
  }

  // Throttled fetching to respect Gmail API per-user rate limits
  const messages: GmailMessageResponse[] = [];
  const fetchChunks = splitIntoBatches(refsToFetch, GMAIL_FETCH_CONCURRENCY);
  for (let i = 0; i < fetchChunks.length; i++) {
    if (i > 0) {
      await sleepMs(GMAIL_FETCH_PAUSE_MS);
    }
    const chunkResults = await Promise.all(
      fetchChunks[i].map((ref) =>
        gmailGetJson<GmailMessageResponse>(
          `/messages/${encodeURIComponent(ref.id)}?format=full`,
          accessToken
        )
      )
    );
    messages.push(...chunkResults);
  }

  const nonCandidateIds: string[] = [];
  const candidates: GmailEmailCandidate[] = [];
  let newlyInspected = 0;

  for (const msg of messages) {
    const headers = msg.payload?.headers;
    const rawSubject = getHeader(headers, 'Subject');
    const rawSender = getHeader(headers, 'From');
    const rfcMessageId = getHeader(headers, 'Message-ID');
    const messageId = rfcMessageId || `gmail:${msg.id}`;

    // Secondary dedup check by RFC Message-ID header
    if (
      processedIds.has(messageId) ||
      processedIds.has(`gmail:${msg.id}`) ||
      processedIds.has(msg.id)
    ) {
      skippedAlreadyProcessed += 1;
      continue;
    }

    newlyInspected += 1;

    const recordIds = [`gmail:${msg.id}`];
    if (rfcMessageId) recordIds.push(rfcMessageId);

    if (isSpamEmail(rawSender, rawSubject)) {
      nonCandidateIds.push(...recordIds);
      continue;
    }

    const body = extractGmailMessageBody(msg);
    if (!hasDeadlineKeywords(rawSubject, body)) {
      nonCandidateIds.push(...recordIds);
      continue;
    }

    candidates.push({
      id: messageId,
      gmailId: msg.id,
      subject: rawSubject || fallbacks.noSubject,
      sender: rawSender || fallbacks.unknownSender,
      body,
    });
  }

  return {
    totalMatchedInWindow: refs.length,
    skippedAlreadyProcessed,
    newlyInspected,
    nonCandidateIds,
    candidates,
  };
}
