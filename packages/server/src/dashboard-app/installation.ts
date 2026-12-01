import { installSnippet } from '../../../shared/src/install-snippet';
import { apiFetch } from './api';
import type { AppToken, Project } from './api';

export interface InstallationController {
  show: (step: 'install' | 'verify') => void;
  dispose: () => void;
  updateTokens: (tokens: AppToken[]) => void;
  updateProject: (project: Project) => void;
}

export const NPM_SDK_PUBLISHED = false;
export const LOCALHOST_NOTE = '127.0.0.1 is a different host from localhost: add it too if you use it.';

interface RejectionExplanation { reason: string; fix: string }

const HOST_FIX = (host: string): string => `Add ${host} under Allowed addresses in settings → install & domains, then send another report. If you do not recognise this host, you can ignore the attempt.`;

export function explainRejection(code: string, host: string | null): RejectionExplanation {
  const named = host ?? 'the page host';
  switch (code) {
    case 'domain_mismatch':
    case 'cors_origin':
      return { reason: `${named} is not an allowed address.`, fix: host ? HOST_FIX(host) : 'Add the host of the page that sends reports under Allowed addresses in settings → install & domains, then send another report.' };
    case 'verification_required':
      return { reason: 'the bot-protection check did not run.', fix: `Reload the page and send again. If it keeps failing, make sure an ad blocker or the page's Content Security Policy is not blocking the challenge frame (the page needs frame-src ${location.origin}).` };
    case 'verification_failed':
      return { reason: 'the bot-protection check was refused.', fix: 'Reload the page and send again. If it keeps failing, retry bot protection in settings → install & domains.' };
    case 'honeypot':
      return { reason: 'a hidden spam-trap field was filled in.', fix: 'Try again in a clean browser profile; autofill or a script may be filling hidden fields.' };
    case 'link_only':
      return { reason: 'the report text was only a link.', fix: 'Add a few words that describe the problem.' };
    case 'invalid_payload':
      return { reason: 'the report did not have the expected format.', fix: 'Copy the current snippet from settings → install & domains and send again.' };
    case 'too_large':
      return { reason: 'the report was too large.', fix: 'Send a shorter report.' };
    case 'rate_limited':
      return { reason: 'too many reports were sent in a short time.', fix: 'Wait a minute and send again.' };
    case 'daily_limit':
      return { reason: 'the daily report limit for this token was reached.', fix: 'Try again after 00:00 UTC.' };
    case 'balance_exhausted':
      return { reason: 'the monthly report allowance is used up.', fix: 'Open settings → billing & usage to see your allowance.' };
    case 'not_found':
      return { reason: 'the app for this token was not found.', fix: 'Check that the app token belongs to this app.' };
    default:
      return { reason: `the server answered ${code}.`, fix: 'Send another report; if it keeps failing, contact support.' };
  }
}

export async function saveProjectDomains(id: string, domains: string): Promise<string[]> {
  const saved = await apiFetch<{ ok: boolean; domains: string[] }>(`/api/projects/${encodeURIComponent(id)}`, undefined, { method: 'PATCH', body: JSON.stringify({ domains }) });
  return saved.domains;
}

export function botProtectionReady(project: Project): boolean {
  return Boolean(project.turnstile_sitekey) || project.turnstile_source === 'byok';
}

export function snippets(token: string, version: { url: string }, domains?: string): Record<string, string> {
  const endpoint = location.origin;
  const values = JSON.stringify({ endpoint, apiKey: token }, null, 2);
  const sdkUrl = new URL(version.url, endpoint).href;
  const script = installSnippet(endpoint, sdkUrl, token);
  const bundlerLine = NPM_SDK_PUBLISHED ? ' A bundler app may instead install testosaurus-sdk and call init in a client-side layout entry.' : '';
  return {
    ...(NPM_SDK_PUBLISHED ? { npm: `import { init } from 'testosaurus-sdk';\n\nawait init(${values});` } : {}),
    script,
    agent: `Integrate the Testosaurus feedback widget into this app.\n\nRead the app's framework and entry points first. Add these tags once to the HTML layout or document head that every page uses, in this order, so the queue stub runs before the deferred hosted SDK:\n\n${script}\n\nFor framework apps, put them in the root HTML template or layout and keep the init call in the browser.${bundlerLine}\n\nThe apiKey is a public app token, not a private access key. Configured domains: ${domains?.trim() || 'none — add the app host under Allowed addresses in settings → install & domains before testing'}. If the app sends a Content Security Policy, it needs script-src ${endpoint}, connect-src ${endpoint}, frame-src ${endpoint}, style-src 'unsafe-inline' and img-src data:, and the inline stub and init call need a nonce or hash. Under require-trusted-types-for 'script', also allow trusted-types testosaurus html2canvas-pro; without html2canvas-pro, screenshots are skipped.\n\nVerify the widget opens, submit a test report, and confirm that report in the dashboard. Do not claim success from the widget mounting alone. Report the files changed and any blocked verification.`,
    values: `endpoint: ${endpoint}\napiKey: ${token}`
  };
}
