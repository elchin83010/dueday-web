export interface ParsedEmlContent {
  subject: string;
  sender: string;
  messageId: string;
  body: string;
}

const MAX_BODY_LENGTH = 2500;
const EMAIL_DISCLAIMER_FOOTER_REGEX =
  /UYARI:\s*Bu e-posta ve ekleri|NOTIFICATION:\s*The information contained in this e-mail/i;

export function stripEmailFooter(text: string): string {
  return text.split(EMAIL_DISCLAIMER_FOOTER_REGEX)[0].trim();
}

export function cleanHtmlToText(rawHtml: string): string {
  const withoutScripts = rawHtml
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const doc = new DOMParser().parseFromString(withoutScripts, 'text/html');
  const text = doc.body.textContent ?? '';
  return text.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

function decodeCharsetBytes(bytes: Uint8Array, charset: string): string {
  const normalized = (charset || 'utf-8').trim().toLowerCase();
  try {
    return new TextDecoder(normalized, { fatal: false }).decode(bytes);
  } catch {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }
}

function base64ToBytes(b64: string): Uint8Array {
  const cleaned = b64.replace(/\s+/g, '');
  try {
    const bin = atob(cleaned);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  } catch {
    return new TextEncoder().encode(b64);
  }
}

function quotedPrintableToBytes(input: string, isHeader = false): Uint8Array {
  const unfolded = isHeader ? input.replace(/_/g, ' ') : input.replace(/=\r?\n/g, '');
  const out: number[] = [];
  for (let i = 0; i < unfolded.length; i++) {
    const ch = unfolded[i];
    if (ch === '=' && i + 2 < unfolded.length) {
      const hex = unfolded.slice(i + 1, i + 3);
      if (/^[0-9A-Fa-f]{2}$/.test(hex)) {
        out.push(Number.parseInt(hex, 16));
        i += 2;
        continue;
      }
    }
    out.push(unfolded.charCodeAt(i) & 0xff);
  }
  return new Uint8Array(out);
}

function decodeMimeWords(raw: string): string {
  // Collapse whitespace between adjacent encoded-words per RFC 2047
  const collapsed = raw.replace(/\?=\s+=\?/g, '?==?');
  return collapsed.replace(
    /=\?([^?]+)\?([BQ])\?([^?]*)\?=/gi,
    (_, charset: string, encoding: string, payload: string) => {
      const enc = encoding.toUpperCase();
      const bytes =
        enc === 'B' ? base64ToBytes(payload) : quotedPrintableToBytes(payload, true);
      return decodeCharsetBytes(bytes, charset);
    }
  );
}

function splitHeadersAndBody(raw: string): { headers: Map<string, string>; body: string } {
  const sepMatch = /\r?\n\r?\n/.exec(raw);
  const headerPart = sepMatch ? raw.slice(0, sepMatch.index) : raw;
  const bodyPart = sepMatch ? raw.slice(sepMatch.index + sepMatch[0].length) : '';

  const unfoldedLines: string[] = [];
  for (const line of headerPart.split(/\r?\n/)) {
    if (/^[ \t]/.test(line) && unfoldedLines.length > 0) {
      unfoldedLines[unfoldedLines.length - 1] += ` ${line.trim()}`;
    } else if (line.trim()) {
      unfoldedLines.push(line);
    }
  }

  const headers = new Map<string, string>();
  for (const line of unfoldedLines) {
    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) continue;
    const key = line.slice(0, colonIdx).trim().toLowerCase();
    const val = line.slice(colonIdx + 1).trim();
    if (!headers.has(key)) {
      headers.set(key, val);
    }
  }

  return { headers, body: bodyPart };
}

function parseParam(headerVal: string, paramName: string): string {
  const re = new RegExp(`${paramName}\\s*=\\s*(?:"([^"]+)"|([^;\\s]+))`, 'i');
  const match = re.exec(headerVal);
  return (match?.[1] ?? match?.[2] ?? '').trim();
}

function decodePartBody(rawBody: string, transferEncoding: string, charset: string): string {
  const enc = transferEncoding.trim().toLowerCase();
  if (enc === 'base64') {
    return decodeCharsetBytes(base64ToBytes(rawBody), charset);
  }
  if (enc === 'quoted-printable') {
    return decodeCharsetBytes(quotedPrintableToBytes(rawBody, false), charset);
  }
  return rawBody;
}

function extractParts(
  rawPart: string,
  plainParts: string[],
  htmlParts: string[],
  depth = 0
): void {
  if (depth > 8) return;
  const { headers, body } = splitHeadersAndBody(rawPart);
  const disposition = (headers.get('content-disposition') ?? '').toLowerCase();
  if (disposition.includes('attachment')) {
    return;
  }

  const contentType = headers.get('content-type') ?? 'text/plain; charset=utf-8';
  const lowerCt = contentType.toLowerCase();
  const transferEncoding = headers.get('content-transfer-encoding') ?? '';
  const charset = parseParam(contentType, 'charset') || 'utf-8';

  if (lowerCt.startsWith('multipart/')) {
    const boundary = parseParam(contentType, 'boundary');
    if (!boundary) return;
    const marker = `--${boundary}`;
    const chunks = body.split(marker);
    for (let i = 1; i < chunks.length; i++) {
      const chunk = chunks[i];
      if (chunk.startsWith('--')) break;
      const trimmedChunk = chunk.replace(/^\r?\n/, '').replace(/\r?\n$/, '');
      if (trimmedChunk) {
        extractParts(trimmedChunk, plainParts, htmlParts, depth + 1);
      }
    }
    return;
  }

  const decoded = decodePartBody(body, transferEncoding, charset);
  if (lowerCt.startsWith('text/plain')) {
    plainParts.push(decoded);
  } else if (lowerCt.startsWith('text/html')) {
    htmlParts.push(decoded);
  }
}

export function parseEmlFileText(rawEml: string): ParsedEmlContent {
  const { headers } = splitHeadersAndBody(rawEml);
  const subject = decodeMimeWords(headers.get('subject') ?? '').trim();
  const sender = decodeMimeWords(headers.get('from') ?? '').trim();
  const messageId = (headers.get('message-id') ?? '').trim();

  const plainParts: string[] = [];
  const htmlParts: string[] = [];
  extractParts(rawEml, plainParts, htmlParts);

  let bodyText = '';
  if (plainParts.length > 0) {
    const combined = plainParts.join('\n').replace(/\s+/g, ' ').trim();
    const cleaned = stripEmailFooter(combined);
    if (cleaned) {
      bodyText = cleaned.slice(0, MAX_BODY_LENGTH);
    }
  }

  if (!bodyText && htmlParts.length > 0) {
    const combined = htmlParts.join('\n');
    const cleaned = stripEmailFooter(cleanHtmlToText(combined));
    bodyText = cleaned.slice(0, MAX_BODY_LENGTH);
  }

  return {
    subject,
    sender,
    messageId,
    body: bodyText,
  };
}

export function cleanPastedEmailBody(rawText: string): string {
  const looksHtml = /<(html|body|div|p|table|br)\b/i.test(rawText);
  const text = looksHtml ? cleanHtmlToText(rawText) : rawText;
  return stripEmailFooter(text.replace(/\s+/g, ' ').trim()).slice(0, MAX_BODY_LENGTH);
}
