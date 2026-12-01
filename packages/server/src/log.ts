export type LogFields = Record<string, unknown>;

const MAX_ERROR_TEXT = 500;
const MAX_SCANNED_TEXT = MAX_ERROR_TEXT * 8;
const TOKEN_BOUNDARY = /[\s<>"'(),;:]/;

function describeError(err: unknown): string {
  try {
    return String(err);
  } catch {
    return 'Unprintable error';
  }
}

function scannedText(err: unknown): string {
  const text = describeError(err);
  if (text.length <= MAX_SCANNED_TEXT) return text;
  let end = MAX_SCANNED_TEXT;
  while (end > 0 && !TOKEN_BOUNDARY.test(text.charAt(end))) end -= 1;
  return text.slice(0, end);
}

export function errorText(err: unknown): string {
  return scannedText(err)
    .replace(/[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+\.[A-Za-z]{2,}/g, '[email]')
    .replace(/\b(?:sk|pk|rk|whsec)_[A-Za-z0-9_]+/g, '[redacted]')
    .replace(/\bBearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/(https?:\/\/[^\s/?#]+)[^\s]*/g, '$1')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .slice(0, MAX_ERROR_TEXT);
}

export function logFailure(event: string, fields: LogFields = {}): void {
  console.error(JSON.stringify({ event, ...fields }));
}

export function logError(event: string, err: unknown, fields: LogFields = {}): void {
  logFailure(event, { ...fields, error: errorText(err) });
}
