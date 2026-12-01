import type { MetricsDocument } from './db/metrics';
import type { Env } from './types';
import { brandedEmail } from './email-template';
import { dashboardUrlFor } from './notify';

export interface DigestEmail {
  subject: string;
  text: string;
  html: string;
}

function metricRow(label: string, value: string): string {
  return `<tr><td style="padding:6px 12px;border-bottom:1px solid #e2e4dc;font-size:13px;color:#0b0f0c;">${label}</td><td align="right" style="padding:6px 12px;border-bottom:1px solid #e2e4dc;font-size:13px;font-weight:600;color:#0b0f0c;">${value}</td></tr>`;
}

export function formatMetricsDigest(m: MetricsDocument): string {
  const lines: string[] = [];
  lines.push(`Testosaurus weekly metrics (${m.generatedAt.slice(0, 10)})`);
  lines.push('');
  lines.push('Funnel');
  lines.push(`- signups: ${m.funnel.signups30d} in 30d, ${m.funnel.signupsTotal} total`);
  lines.push(`- integrated (>=1 project with a submission): ${m.funnel.integrated}`);
  lines.push(`- activated within 7d of signup: ${m.funnel.activated7d}`);
  lines.push(`- paid: ${m.funnel.paid}`);
  lines.push('');
  lines.push('Time to first submit');
  if (m.ttv.medianMinutes === null) {
    lines.push('- no activated accounts yet');
  } else {
    lines.push(`- median: ${m.ttv.medianMinutes} min`);
    lines.push(`- p90: ${m.ttv.p90Minutes} min`);
  }
  lines.push('');
  lines.push('Activity (submission or dashboard sign-in)');
  lines.push(`- WAU: ${m.activity.wau}`);
  lines.push(`- MAU: ${m.activity.mau}`);
  lines.push('');
  lines.push('Weekly cohorts (signups, active w0..w7)');
  for (const cohort of m.cohorts) {
    lines.push(`- ${cohort.weekStart}: ${cohort.signups}, ${cohort.active.join(' ')}`);
  }
  lines.push('');
  lines.push('Revenue');
  lines.push(`- plans: free ${m.revenue.planMix.free}, pro ${m.revenue.planMix.pro}, enterprise ${m.revenue.planMix.enterprise}`);
  lines.push(`- topups 30d: ${m.revenue.topups30d.count} worth ${m.revenue.topups30d.micros} micros`);
  lines.push(`- upgrades 30d: ${m.revenue.upgrades30d}`);
  lines.push(`- churn 30d (approx): ${m.revenue.churn30d}`);
  return lines.join('\n');
}

export function metricsDigestEmail(env: Pick<Env, 'APP_BASE_URL'>, m: MetricsDocument): DigestEmail {
  const text = formatMetricsDigest(m);
  const rows = [
    metricRow('Signups (30d / total)', `${m.funnel.signups30d} / ${m.funnel.signupsTotal}`),
    metricRow('Integrated', String(m.funnel.integrated)),
    metricRow('Activated within 7d', String(m.funnel.activated7d)),
    metricRow('Paid', String(m.funnel.paid)),
    metricRow('Median time to first submit', m.ttv.medianMinutes === null ? '—' : `${m.ttv.medianMinutes} min`),
    metricRow('WAU / MAU', `${m.activity.wau} / ${m.activity.mau}`),
    metricRow('Top-ups 30d', `${m.revenue.topups30d.count} worth ${m.revenue.topups30d.micros} micros`),
    metricRow('Upgrades 30d', String(m.revenue.upgrades30d)),
    metricRow('Churn 30d (approx)', String(m.revenue.churn30d))
  ].join('');
  const branded = brandedEmail(env, {
    preheader: `${m.funnel.signups30d} signups, ${m.funnel.paid} paid this week`,
    mascot: { file: 'testo-newsdesk.png', alt: 'Testo presenting the week from a news desk' },
    heading: 'Your Testosaurus week',
    bodyHtml: `<p style="margin:0 0 16px 0;">Testo counted everything so you don't have to.</p><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border:1px solid #e2e4dc;border-radius:4px;">${rows}</table>`,
    bodyText: text,
    secondaryLink: { label: 'Open the dashboard', href: dashboardUrlFor(env) },
    footerNote: `Plans: free ${m.revenue.planMix.free}, pro ${m.revenue.planMix.pro}, enterprise ${m.revenue.planMix.enterprise}.`
  });
  return {
    subject: `Testosaurus weekly metrics (${m.generatedAt.slice(0, 10)})`,
    text,
    html: branded.html
  };
}
