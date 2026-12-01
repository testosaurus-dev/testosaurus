import { revealInvisibleCharacters } from './text';

export const URL_MAX = 2000;
export const TITLE_MAX = 500;
export const USER_AGENT_MAX = 500;
export const LANGUAGE_MAX = 50;
export const CONSOLE_TEXT_MAX = 2000;
export const CONSOLE_ENTRIES_MAX = 20;
export const RAW_MAX = 5300;

const REDACTED = '[redacted]';
const REDACTED_VALUE = 'redacted';
const SENSITIVE_PARAMS = new Set(['token', 'accesstoken', 'idtoken', 'refreshtoken', 'code', 'state', 'key', 'apikey', 'secret', 'password', 'session', 'sid', 'auth', 'sig', 'signature', 'otp', 'email']);
const SENSITIVE_PARAM_SUFFIXES = ['token', 'secret', 'signature', 'password', 'apikey', 'sessionid', 'sessid', 'email'];
const EVERYDAY_WORD_PARAMS = new Set(['code', 'state', 'key', 'session', 'auth']);
const NON_SECRET_VALUES = new Set(['undefined', 'null', 'true', 'false', REDACTED_VALUE]);

const URL_IN_TEXT = /https?:\/\/[^\s<>"'`]+/gi;
const STACK_POSITION = /:\d+:\d+$/;
const URL_CREDENTIALS = /^([a-z][a-z0-9+.-]*:\/\/)[^/?#@]*@/i;
const JWT = /(^|[^A-Za-z0-9_-])eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g;
const BEARER = /\b(bearer)\s+[A-Za-z0-9._~+/-]{8,}=*/gi;
const BASIC = /\b(basic)\s+([A-Za-z0-9+/]{8,}={0,2})/gi;
const EMAIL_RUN = /(^|[^A-Za-z0-9._%+@-])([A-Za-z0-9._%+-]*@[A-Za-z0-9._%+@-]*)/g;
const EMAIL_DOMAIN = /^[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/;
const EQUALS_PAIR = /(^|[^A-Za-z0-9_.%-])([A-Za-z][A-Za-z0-9_.%-]{0,63})=([^\s&;,'"`<>()[\]{}?#]+)/g;
const COLON_PAIR = /(^|[^A-Za-z0-9_.%-])(["']?)([A-Za-z][A-Za-z0-9_.%-]{0,63})\2(\s{0,3}:\s{0,3})(["']?)([^\s&;,'"`<>()[\]{}?#=:]+)(?=[\s&;,'"`<>()[\]{}?#]|$)/g;
const HEX_RUN = /[0-9a-fA-F]{32,}/g;
const TOKEN_RUN = /[A-Za-z0-9+/_-]{32,}/g;
const TOKEN_SEPARATORS = /([-_/+]+)/;
const WORD = /^(?:[A-Z]?[a-z]+|[A-Z]+|\d+)$/;
const WORD_PART = /[A-Z]{2,}(?![a-z])|[A-Z]?[a-z]+|[A-Z]|\d+/g;
const VOWEL = /[aeiouy]/i;
const MIN_TOKEN_CORE = 20;
const MAX_RANDOM_WORD_PART_LENGTH = 2.6;
const MIN_VOWELLESS_SYLLABLES = 2;
const MIN_VOWELLESS_SHARE = 1 / 3;

function looksRandom(run: string): boolean {
  return /[a-z]/.test(run) && /[A-Z]/.test(run) && /[0-9]/.test(run);
}

function isWord(segment: string): boolean {
  return WORD.test(segment);
}

function looksLikeToken(core: string): boolean {
  if (core.length < MIN_TOKEN_CORE || !looksRandom(core)) return false;
  const parts = core.match(WORD_PART) ?? [];
  if (core.length / Math.max(parts.length, 1) < MAX_RANDOM_WORD_PART_LENGTH) return true;
  const syllables = parts.filter((part) => part.length >= 2 && /[a-z]/.test(part));
  const vowelless = syllables.filter((part) => !VOWEL.test(part)).length;
  return vowelless >= MIN_VOWELLESS_SYLLABLES && vowelless / syllables.length >= MIN_VOWELLESS_SHARE;
}

function redactTokenRun(run: string): string {
  const pieces = run.split(TOKEN_SEPARATORS);
  const segments = pieces.filter((_piece, index) => index % 2 === 0);
  const isCore = (segment: string): boolean => segment !== '' && !isWord(segment);
  const first = segments.findIndex(isCore);
  if (first === -1) return run;
  const last = segments.length - 1 - [...segments].reverse().findIndex(isCore);
  const core = segments.slice(first, last + 1).filter(isCore).join('');
  if (!looksLikeToken(core)) return run;
  return `${pieces.slice(0, first * 2).join('')}${REDACTED}${pieces.slice(last * 2 + 1).join('')}`;
}

function redactBasicCredential(match: string, word: string, credential: string): string {
  return isWord(credential.replace(/=+$/, '')) ? match : `${word} ${REDACTED}`;
}

function redactEmailRun(match: string, boundary: string, run: string): string {
  let end = run.length;
  while (end > 0 && run[end - 1] === '.') end -= 1;
  const parts = run.slice(0, end).split('@');
  const holdsEmail = parts.some((part, index) => index > 0 && parts[index - 1] !== '' && EMAIL_DOMAIN.test(part));
  return holdsEmail ? `${boundary}${REDACTED}${run.slice(end)}` : match;
}

function decodeComponent(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '));
  } catch {
    return value;
  }
}

function paramKey(name: string): string {
  return decodeComponent(name).toLowerCase().replace(/[^a-z0-9]/g, '');
}

function isSensitiveParam(name: string): boolean {
  const key = paramKey(name);
  return SENSITIVE_PARAMS.has(key) || SENSITIVE_PARAM_SUFFIXES.some((suffix) => key.endsWith(suffix));
}

function isSecretValue(value: string): boolean {
  return !NON_SECRET_VALUES.has(value.toLowerCase());
}

function redactEqualsPair(match: string, boundary: string, name: string, value: string): string {
  const position = STACK_POSITION.exec(value)?.[0] ?? '';
  const secret = value.slice(0, value.length - position.length);
  return isSensitiveParam(name) && isSecretValue(secret) ? `${boundary}${name}=${REDACTED_VALUE}${position}` : match;
}

function redactColonPair(match: string, boundary: string, nameQuote: string, name: string, separator: string, valueQuote: string, value: string): string {
  if (EVERYDAY_WORD_PARAMS.has(paramKey(name)) || !isSensitiveParam(name) || !isSecretValue(value)) return match;
  return `${boundary}${nameQuote}${name}${nameQuote}${separator}${valueQuote}${REDACTED_VALUE}`;
}

function maskSecretPatterns(value: string): string {
  return value
    .replace(JWT, `$1${REDACTED}`)
    .replace(BEARER, (_match, word: string) => `${word} ${REDACTED}`)
    .replace(BASIC, redactBasicCredential)
    .replace(EMAIL_RUN, redactEmailRun)
    .replace(HEX_RUN, REDACTED)
    .replace(TOKEN_RUN, redactTokenRun)
    .replace(EQUALS_PAIR, redactEqualsPair)
    .replace(COLON_PAIR, redactColonPair);
}

function redactParam(pair: string): string {
  const separator = pair.indexOf('=');
  if (separator === -1) return pair;
  const name = pair.slice(0, separator);
  if (isSensitiveParam(name)) return `${name}=${REDACTED_VALUE}`;
  const value = pair.slice(separator + 1);
  const decoded = decodeComponent(value);
  if (decoded === value) return pair;
  const redacted = maskSecretPatterns(decoded);
  return redacted === decoded ? pair : `${name}=${encodeURIComponent(redacted)}`;
}

function isHashRoute(fragment: string): boolean {
  return (fragment.startsWith('/') || fragment.startsWith('!/')) && !fragment.includes('=');
}

export function clamp(value: string, max: number): string {
  if (value.length <= max) return value;
  let end = max - 3;
  const last = value.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) end -= 1;
  return `${value.slice(0, end)}...`;
}

export function redactUrl(value: string): string {
  const hashAt = value.indexOf('#');
  const beforeHash = hashAt === -1 ? value : value.slice(0, hashAt);
  const fragment = hashAt === -1 ? '' : value.slice(hashAt + 1);
  const queryAt = beforeHash.indexOf('?');
  const base = (queryAt === -1 ? beforeHash : beforeHash.slice(0, queryAt)).replace(URL_CREDENTIALS, '$1');
  const query = queryAt === -1 ? '' : `?${beforeHash.slice(queryAt + 1).split('&').map(redactParam).join('&')}`;
  const hash = isHashRoute(fragment) ? `#${fragment}` : '';
  return maskSecretPatterns(`${base}${query}${hash}`);
}

function redactUrlInText(url: string): string {
  const position = STACK_POSITION.exec(url)?.[0] ?? '';
  return `${redactUrl(url.slice(0, url.length - position.length))}${position}`;
}

export function redactSecrets(value: string): string {
  return maskSecretPatterns(value.replace(URL_IN_TEXT, redactUrlInText));
}

export function sanitizeUrl(value: string): string {
  return clamp(redactUrl(value), URL_MAX);
}

export function sanitizeText(value: string, max: number): string {
  return clamp(redactSecrets(revealInvisibleCharacters(value)), max);
}
