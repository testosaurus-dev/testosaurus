import { connectAgentName } from './connect-codes';
import type { ConnectClient } from './connect-codes';
import { TOR_COUNTRY } from './db/connect-requests';
import type { ConnectLocation } from './db/connect-requests';
import { allowEmail, refundEmail } from './db/email-sends';
import { deliverEmail, mailboxAddress } from './email-send';
import { brandedEmail, escapeHtml } from './email-template';
import { dashboardUrlFor } from './notify';
import type { Env } from './types';

const NOTICES_PER_ADDRESS_PER_DAY = 10;
const KIND = 'agent_connected';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const PARAGRAPH = 'margin:0 0 12px 0;';

export interface ConnectNoticeInput {
  email: string;
  client: ConnectClient;
  keyName: string;
  projectName: string;
  domains: string[];
  requester: ConnectLocation;
  approver: ConnectLocation;
  consumer: ConnectLocation;
  connectedAt: Date;
  deviceName: string | null;
}

function countryName(code: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

function place(location: ConnectLocation): string {
  if (location.country === TOR_COUNTRY) return 'from the Tor network';
  const country = location.country === null ? null : countryName(location.country);
  if (location.city !== null && country !== null) return `near ${location.city}, ${country}`;
  if (location.city !== null) return `near ${location.city}`;
  return country === null ? 'from an unknown location' : `in ${country}`;
}

function formatUtc(date: Date): string {
  const hours = String(date.getUTCHours()).padStart(2, '0');
  const minutes = String(date.getUTCMinutes()).padStart(2, '0');
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()} at ${hours}:${minutes} UTC`;
}

function listOf(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

export async function sendConnectNotice(env: Env, input: ConnectNoticeInput): Promise<void> {
  if (!(await allowEmail(env.DB, KIND, input.email, NOTICES_PER_ADDRESS_PER_DAY, 'day'))) return;
  const agent = connectAgentName(input.client);
  const device = input.deviceName === null ? '' : `, which called itself \u201c${input.deviceName}\u201d,`;
  const opening = `${agent}${device} connected to your account on ${formatUtc(input.connectedAt)}.`;
  const key = `It has a triage key named \u201c${input.keyName}\u201d: it can read issues and reports and record fixes; it can't change settings, delete data or spend credit.`;
  const app = `App: ${input.projectName}${input.domains.length > 0 ? `, accepting reports from ${listOf(input.domains)}` : ''}`;
  const places = `Approximate places, from the network: requested ${place(input.requester)}, approved ${place(input.approver)}, connected ${place(input.consumer)}.`;
  const advice = 'If this wasn\'t you, revoke the key now with the button below, then choose \u201cForgot password?\u201d on the sign-in page to set a new password, which signs every other device out.';
  const branded = brandedEmail(env, {
    mascot: { file: 'testo-keymaster.png', alt: 'Testo waving, with keys floating around him' },
    eyebrow: { text: 'agent access' },
    heading: `${escapeHtml(agent)} can now read your issues`,
    textHeading: `${agent} can now read your issues`,
    bodyHtml: [opening, key, app, places, advice].map((line) => `<p style="${PARAGRAPH}">${escapeHtml(line)}</p>`).join(''),
    bodyText: `${opening}\n\n${key}\n${app}\n\n${places}\n\n${advice}`,
    button: { label: 'Review agent access', href: `${dashboardUrlFor(env)}?view=workspace` }
  });
  const delivered = await deliverEmail(env, {
    to: input.email,
    from: { email: mailboxAddress(env, 'alerts'), name: 'Testosaurus' },
    subject: `${agent} connected to your Testosaurus account`,
    text: branded.text,
    html: branded.html
  }, KIND);
  if (!delivered) await refundEmail(env.DB, KIND, input.email, 'day');
}
