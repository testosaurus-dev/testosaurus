import type { Env } from './types';
import { platformHost } from './config';

export type Mailbox = 'alerts' | 'reports' | 'support';

export function mailboxAddress(env: Pick<Env, 'APP_BASE_URL'>, mailbox: Mailbox): string {
  return `${mailbox}@${platformHost(env)}`;
}

export interface OutgoingEmail {
  to: string;
  from: { email: string; name: string };
  subject: string;
  text: string;
  html: string;
  headers?: Record<string, string>;
  replyTo?: string | null;
}

function failureCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof err.code === 'string' && err.code) return err.code;
  if (err instanceof Error && err.name) return err.name;
  return 'unknown';
}

function logFailure(kind: string, code: string): void {
  console.error(JSON.stringify({ event: 'email.failed', kind, code }));
}

export async function deliverEmail(env: Pick<Env, 'EMAIL' | 'APP_BASE_URL'>, message: OutgoingEmail, kind: string): Promise<boolean> {
  if (!env.EMAIL) {
    logFailure(kind, 'unbound');
    return false;
  }
  try {
    const { replyTo, ...rest } = message;
    await env.EMAIL.send(replyTo === null ? rest : { ...rest, replyTo: replyTo ?? mailboxAddress(env, 'support') });
    return true;
  } catch (err) {
    logFailure(kind, failureCode(err));
    return false;
  }
}
