import { constantTimeEqual } from 'better-auth/crypto';

export const TOTP_STEP_MS = 30_000;
export const TOTP_DIGITS = 6;
export const TOTP_MIN_KEY_BYTES = 16;

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const CODE_PATTERN = /^\d{6}$/;
const CODE_MODULUS = 10 ** TOTP_DIGITS;
const ACCEPTED_OFFSETS = [-1, 0, 1];

export function decodeBase32(text: string): Uint8Array | null {
  const cleaned = text.replace(/[\s=]/g, '').toUpperCase();
  if (cleaned === '') return null;
  const bytes: number[] = [];
  let accumulator = 0;
  let bits = 0;
  for (const char of cleaned) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index < 0) return null;
    accumulator = ((accumulator << 5) | index) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((accumulator >>> bits) & 0xff);
    }
  }
  return new Uint8Array(bytes);
}

export function totpStep(nowMs: number): number {
  return Math.floor(nowMs / TOTP_STEP_MS);
}

export async function totpCode(key: Uint8Array, step: number): Promise<string> {
  const counter = new ArrayBuffer(8);
  const view = new DataView(counter);
  view.setUint32(0, Math.floor(step / 2 ** 32));
  view.setUint32(4, step >>> 0);
  const hmacKey = await crypto.subtle.importKey('raw', new Uint8Array(key), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', hmacKey, counter));
  const offset = mac[mac.length - 1] & 0x0f;
  const binary = ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(binary % CODE_MODULUS).padStart(TOTP_DIGITS, '0');
}

export async function matchTotpStep(key: Uint8Array, code: string, nowMs: number): Promise<number | null> {
  if (!CODE_PATTERN.test(code)) return null;
  const current = totpStep(nowMs);
  const steps = ACCEPTED_OFFSETS.map((offset) => current + offset);
  const candidates = await Promise.all(steps.map((step) => totpCode(key, step)));
  const matches = candidates.map((candidate) => constantTimeEqual(candidate, code));
  const index = matches.indexOf(true);
  return index < 0 ? null : steps[index];
}
