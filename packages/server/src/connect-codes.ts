import { generateKeyRaw } from './db/management-keys';
import { hmacHex } from './asset-tokens';

export const CONNECT_CLIENTS = ['claude-code', 'codex', 'cursor', 'other'] as const;
export const CONNECT_FRAMEWORKS = ['next-app', 'next-pages', 'vite', 'html', 'other'] as const;

export type ConnectClient = (typeof CONNECT_CLIENTS)[number];
export type ConnectFramework = (typeof CONNECT_FRAMEWORKS)[number];

const USER_CODE_ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ';
const USER_CODE_LENGTH = 8;

const REJECTION_LIMIT = 240;
const USER_CODE_PATTERN = /^[BCDFGHJKLMNPQRSTVWXZ]{8}$/;
const USER_CODE_SEPARATORS = /[\s\-–]/g;
const USER_CODE_HASH_PREFIX = 'connect-user-code:';
const STRIPPED_CHARACTERS = /[\u0000-\u001F\u007F-\u009F\u200B\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\u{E0000}-\u{E007F}]/gu;

const AGENT_NAMES: Record<ConnectClient, string> = {
  'claude-code': 'Claude Code',
  codex: 'Codex',
  cursor: 'Cursor',
  other: 'Your coding agent'
};

export function connectAgentName(client: ConnectClient): string {
  return AGENT_NAMES[client];
}

export function generateUserCode(): string {
  const letters: string[] = [];
  while (letters.length < USER_CODE_LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(16))) {
      if (byte >= REJECTION_LIMIT) continue;
      letters.push(USER_CODE_ALPHABET[byte % USER_CODE_ALPHABET.length]);
      if (letters.length === USER_CODE_LENGTH) break;
    }
  }
  return letters.join('');
}

export function formatUserCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

export function normalizeUserCode(input: string): string | null {
  const code = input.toUpperCase().replace(USER_CODE_SEPARATORS, '');
  return USER_CODE_PATTERN.test(code) ? code : null;
}

export function hashUserCode(secret: string, code: string): Promise<string> {
  return hmacHex(secret, USER_CODE_HASH_PREFIX + code);
}

export function generateDeviceCode(): string {
  return generateKeyRaw('dc');
}

export function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const collapsed = value.replace(STRIPPED_CHARACTERS, '').trim().replace(/\s+/g, ' ');
  const cut = Array.from(collapsed).slice(0, max).join('').trim();
  return cut === '' ? null : cut;
}
