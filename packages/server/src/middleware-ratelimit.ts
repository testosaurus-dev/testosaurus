import type { MiddlewareHandler } from 'hono';
import type { Env } from './types';
import { logRateLimit as dbLogRateLimit } from './db/misc';

const IPV4_MAPPED = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i;
const HEXTET = /^[0-9a-f]{1,4}$/;

function hextetsOf(part: string): number[] | null {
  if (part === '') return [];
  const values: number[] = [];
  for (const group of part.split(':')) {
    if (!HEXTET.test(group)) return null;
    values.push(parseInt(group, 16));
  }
  return values;
}

function ipv6Hextets(address: string): number[] | null {
  const halves = address.split('%')[0].toLowerCase().split('::');
  if (halves.length > 2) return null;
  const head = hextetsOf(halves[0]);
  if (!head) return null;
  if (halves.length === 1) return head.length === 8 ? head : null;
  const tail = hextetsOf(halves[1]);
  if (!tail) return null;
  const missing = 8 - head.length - tail.length;
  return missing < 1 ? null : [...head, ...new Array<number>(missing).fill(0), ...tail];
}

export function clientIpKey(ip: string): string {
  if (!ip.includes(':')) return ip;
  const mapped = IPV4_MAPPED.exec(ip);
  if (mapped) return mapped[1];
  const hextets = ipv6Hextets(ip);
  if (!hextets) return ip;
  return `${hextets.slice(0, 4).map((value) => value.toString(16)).join(':')}::/64`;
}

export async function logRateLimit(env: Env, scope: string, key: string): Promise<void> {
  await dbLogRateLimit(env.DB, scope, key);
}

export const ipRateLimit: MiddlewareHandler<{ Bindings: Env }> = async (c, next) => {
  const key = clientIpKey(c.req.header('cf-connecting-ip') ?? 'unknown');
  const { success } = await c.env.RATE_LIMITER.limit({ key });
  if (!success) {
    await logRateLimit(c.env, 'ip', key);
    return c.json({ error: 'rate limited', code: 'rate_limited' }, 429);
  }
  await next();
};
