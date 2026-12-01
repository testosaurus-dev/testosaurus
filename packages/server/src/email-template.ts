import type { Env } from './types';
import { platformOrigin } from './config';
import { mailboxAddress } from './email-send';

const IMPRINT = 'Goose Data S.R.L. · Strada Liviu Rebreanu nr. 10, Corp C, Camera 1, Bistriţa, Romania';

const FONT = 'Inter, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif';
const MONO = 'Menlo, Consolas, monospace';
const INK = '#0b0f0c';
const PAPER = '#fbfbf7';
const BODY = '#2e352f';
const MUTED = '#586155';
const HAIRLINE = '#e2e4dc';
const SIGNAL = '#137a45';
const DEFAULT_POSE_SIZE = 88;
const BUTTON_FALLBACK = 'If the button does not work, open this link:';

export interface BrandedEmail {
  text: string;
  html: string;
}

export interface BrandedEmailOptions {
  preheader?: string;
  mascot?: { file: string; alt: string };
  poseSize?: number;
  eyebrow?: { text: string; color?: string };
  heading: string;
  textHeading?: string;
  bodyHtml: string;
  bodyText?: string;
  button?: { label: string; href: string };
  secondaryLink?: { label: string; href: string };
  linkFallback?: boolean;
  expiryLine?: string;
  ignoreLine?: string;
  footerNote?: string;
  manageAlertsUrl?: string;
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}

function htmlToText(html: string): string {
  const withLinks = html.replace(/<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_m, href: string, label: string) => {
    const text = label.replace(/<[^>]+>/g, '').trim();
    return text === href ? href : `${text} (${href})`;
  });
  return withLinks
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function brandedEmail(env: Pick<Env, 'APP_BASE_URL'>, opts: BrandedEmailOptions): BrandedEmail {
  const support = mailboxAddress(env, 'support');
  const preheader = opts.preheader
    ? `<span style="display:none;max-height:0;overflow:hidden;color:${PAPER};font-size:1px;">${opts.preheader}</span>`
    : '';
  const wordmark = `<span style="font-family:${FONT};font-size:26px;font-weight:760;line-height:1;letter-spacing:-0.05em;white-space:nowrap;color:${INK};">testosaurus<span style="color:${SIGNAL};">.</span></span>`;
  const poseSize = opts.poseSize ?? DEFAULT_POSE_SIZE;
  const mascot = opts.mascot
    ? `<tr><td align="center" style="padding:24px 32px 0 32px;"><img src="${platformOrigin(env)}/assets/testo/${opts.mascot.file}" width="${poseSize}" alt="${escapeHtml(opts.mascot.alt)}" style="display:block;margin:0 auto;border:none;width:${poseSize}px;height:auto;"></td></tr>`
    : '';
  const eyebrow = opts.eyebrow
    ? `<p style="margin:0 0 8px 0;font-family:${MONO};font-size:12px;line-height:16px;color:${opts.eyebrow.color ?? MUTED};">${escapeHtml(opts.eyebrow.text)}</p>`
    : '';
  const expiry = opts.button && opts.expiryLine
    ? `<span style="display:inline-block;vertical-align:middle;margin:0 0 16px 0;font-family:${FONT};font-size:13px;line-height:18px;color:${MUTED};">${escapeHtml(opts.expiryLine)}</span>`
    : '';
  const button = opts.button
    ? `<div style="margin:24px 0 0 0;"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="display:inline-block;vertical-align:middle;margin:0 16px 16px 0;"><tr><td bgcolor="${INK}" style="border-radius:4px;"><a href="${opts.button.href}" style="display:inline-block;padding:14px 24px;white-space:nowrap;font-family:${FONT};font-size:14px;line-height:16px;font-weight:600;color:${PAPER};text-decoration:none;border-radius:4px;">${opts.button.label}</a></td></tr></table>${expiry}</div>`
    : '';
  const fallback = opts.button && opts.linkFallback
    ? `<p style="margin:12px 0 0 0;font-family:${FONT};font-size:13px;line-height:20px;color:${MUTED};">${BUTTON_FALLBACK} <a href="${escapeHtml(opts.button.href)}" style="color:${MUTED};word-break:break-all;">${escapeHtml(opts.button.href)}</a></p>`
    : '';
  const secondary = opts.secondaryLink
    ? `<p style="margin:8px 0 0 0;font-family:${FONT};font-size:13px;"><a href="${opts.secondaryLink.href}" style="color:${MUTED};">${opts.secondaryLink.label}</a></p>`
    : '';
  const ignore = opts.ignoreLine
    ? `<p style="margin:20px 0 0 0;font-family:${FONT};font-size:14px;line-height:22px;color:${BODY};">${escapeHtml(opts.ignoreLine)}</p>`
    : '';
  const footerNote = opts.footerNote
    ? `<p style="margin:0 0 12px 0;font-family:${FONT};font-size:12px;line-height:18px;color:${MUTED};">${opts.footerNote}</p>`
    : '';
  const manageAlerts = opts.manageAlertsUrl
    ? `<p style="margin:0 0 12px 0;font-family:${FONT};font-size:12px;line-height:18px;"><a href="${opts.manageAlertsUrl}" style="color:${MUTED};">Manage email alerts</a></p>`
    : '';
  const html = `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background-color:${PAPER};">
${preheader}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:${PAPER};">
<tr><td align="center" style="padding:32px 12px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" style="max-width:600px;width:100%;background-color:#ffffff;border:1px solid ${HAIRLINE};border-radius:4px;">
<tr><td style="padding:28px 32px 0 32px;">${wordmark}</td></tr>
${mascot}
<tr><td style="padding:24px 32px 32px 32px;">
${eyebrow}<h1 style="margin:0 0 16px 0;font-family:${FONT};font-size:22px;line-height:1.3;font-weight:700;color:${INK};">${opts.heading}</h1>
<div style="font-family:${FONT};font-size:15px;line-height:1.6;color:${BODY};">${opts.bodyHtml}</div>
${button}
${fallback}
${secondary}
${ignore}
</td></tr>
<tr><td style="padding:20px 32px;border-top:1px solid ${HAIRLINE};">
${footerNote}
${manageAlerts}
<p style="margin:0;font-family:${FONT};font-size:12px;line-height:18px;color:${MUTED};">${IMPRINT}<br>${support}</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
  const textParts = [opts.textHeading ?? htmlToText(opts.heading), '', opts.bodyText ?? htmlToText(opts.bodyHtml)];
  if (opts.button) textParts.push('', opts.linkFallback ? `${BUTTON_FALLBACK} ${opts.button.href}` : opts.button.href);
  if (opts.button && opts.expiryLine) textParts.push(opts.expiryLine);
  if (opts.secondaryLink) textParts.push('', `${opts.secondaryLink.label}: ${opts.secondaryLink.href}`);
  if (opts.ignoreLine) textParts.push('', opts.ignoreLine);
  if (opts.manageAlertsUrl) textParts.push('', `Manage email alerts: ${opts.manageAlertsUrl}`);
  textParts.push('', '--', IMPRINT, support);
  return { text: textParts.join('\n').trim(), html };
}
