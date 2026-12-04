import type { D1Database } from '@cloudflare/workers-types';
import type { Env } from './types';
import { currentPeriod } from './db/usage';
import { brandedEmail } from './email-template';
import { deliverEmail, mailboxAddress } from './email-send';
import { dashboardUrlFor, listUnsubscribeHeaders } from './notify';
import { billingPurchaseBlock, stripeConfigured } from './billing-mode';
import { formatEuroCents } from './monetization';

export const DEFAULT_BALANCE_WARN_MICROS = 2_000_000;

type BalanceAlertKind = 'low' | 'zero';

interface BalanceAlertRow {
  user_id: string;
  balance_micros: number | string | null;
  email: string;
}

export function balanceWarnMicros(env: Env): number {
  const raw = env.BALANCE_WARN_MICROS;
  const parsed = raw === undefined ? NaN : Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : DEFAULT_BALANCE_WARN_MICROS;
}

function balanceEmail(env: Pick<Env, 'APP_BASE_URL'>, kind: BalanceAlertKind, balanceMicros: number, dashboardUrl: string): { subject: string; text: string; html: string } {
  const owed = balanceMicros < 0 ? ` You owe ${formatEuroCents(-balanceMicros)} from a refunded or disputed payment; your next credit covers it first.` : '';
  const body = kind === 'zero'
    ? `Your managed-run credit is used up. Managed coding runs are paused until credit is granted; write to ${mailboxAddress(env, 'support')}. Your plan allowance keeps working.${owed}`
    : `Your managed-run credit is down to ${formatEuroCents(balanceMicros)}. Managed coding runs use credit granted by the Testosaurus team; write to ${mailboxAddress(env, 'support')} for more.`;
  const branded = brandedEmail(env, {
    preheader: body,
    mascot: kind === 'low'
      ? { file: 'testo-loading.png', alt: 'Testo walking calmly' }
      : { file: 'testo-empty-outlined.png', alt: 'Testo standing with a blank, serious face' },
    eyebrow: { text: 'billing' },
    heading: kind === 'zero' ? 'Managed-run credit empty' : 'Managed-run credit low',
    bodyHtml: `<p style="margin:0 0 12px 0;">${body}</p>`,
    bodyText: body,
    button: { label: 'open usage', href: `${dashboardUrl}?view=usage` },
    ignoreLine: 'You get this because balance alerts are on.',
    footerNote: 'You get one notice per balance level and month.',
    manageAlertsUrl: `${dashboardUrl}?view=usage`
  });
  return {
    subject: kind === 'zero' ? 'Testosaurus: managed-run credit is empty' : 'Testosaurus: managed-run credit is running low',
    text: branded.text,
    html: branded.html
  };
}

export async function checkBalanceAlerts(db: D1Database, env: Env, email: Env['EMAIL']): Promise<number> {
  if (!stripeConfigured(env)) return 0;
  const period = currentPeriod();
  const warnMicros = balanceWarnMicros(env);
  const dashboardUrl = dashboardUrlFor(env);
  const rows = (await db.prepare(
    `SELECT bs.user_id, bs.balance_micros, u.email
     FROM billing_state bs
     JOIN user u ON u.id = bs.user_id
     WHERE bs.balance_micros <= ?
       AND u.emailVerified = 1
       AND u.email IS NOT NULL AND u.email != ''
       AND EXISTS (SELECT 1 FROM billing_topups t WHERE t.user_id = bs.user_id)
       AND NOT EXISTS (SELECT 1 FROM resource_settings rb WHERE rb.owner_id = bs.user_id AND rb.resource = 'balance' AND rb.alert_threshold_pct = 0)`
  ).bind(warnMicros).all()) as { results: BalanceAlertRow[] };
  let sent = 0;
  for (const row of rows.results) {
    if (await billingPurchaseBlock(env, row.user_id)) continue;
    const balanceMicros = Number(row.balance_micros ?? 0);
    const kind: BalanceAlertKind = balanceMicros <= 0 ? 'zero' : 'low';
    const key = `alert:balance:${row.user_id}:${period}:${kind}`;
    const insert = await db.prepare(
      'INSERT OR IGNORE INTO usage_events (id, owner_id, resource, period, units, idempotency_key, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(crypto.randomUUID(), row.user_id, 'balance', period, '0', key, JSON.stringify({ balanceMicros }), new Date().toISOString()).run();
    if ((insert.meta?.changes ?? 0) !== 1) continue;
    const mail = balanceEmail(env, kind, balanceMicros, dashboardUrl);
    const delivered = await deliverEmail({ EMAIL: email, APP_BASE_URL: env.APP_BASE_URL }, {
      to: row.email,
      from: { email: mailboxAddress(env, 'alerts'), name: 'Testosaurus' },
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      headers: listUnsubscribeHeaders(`${dashboardUrl}?view=usage`)
    }, 'balance_alert');
    if (delivered) {
      sent += 1;
      continue;
    }
    await db.prepare('DELETE FROM usage_events WHERE idempotency_key = ?').bind(key).run();
    console.error(JSON.stringify({ event: 'alert.send_failed', kind: 'balance', level: kind }));
  }
  return sent;
}
