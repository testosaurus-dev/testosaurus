import { Hono } from 'hono';
import type { Context } from 'hono';
import type { Env } from './types';
import { ipRateLimit } from './middleware-ratelimit';
import { findReporterContactByToken, findReporterProject, stopReporterContact, suppressReporterAddress } from './db/reporter-contacts';
import { sha256Hex, reporterAppName } from './reporter-contacts';
import { stopChoiceMissingPage, stopChoicePage, stopDonePage, stopInvalidPage } from './reporter-stop-page';

const TOKEN_SHAPE = /^[A-Za-z0-9_-]{20,100}$/;

const PAGE_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"
};

function page(html: string, status: 200 | 400 | 404): Response {
  return new Response(html, { status, headers: PAGE_HEADERS });
}

type StopContext = Context<{ Bindings: Env }>;

async function contactForRequest(c: StopContext) {
  const token = c.req.query('t') ?? '';
  if (!TOKEN_SHAPE.test(token)) return null;
  return findReporterContactByToken(c.env.DB, await sha256Hex(token));
}

async function handleStopPage(c: StopContext): Promise<Response> {
  const contact = await contactForRequest(c);
  if (!contact) return page(stopInvalidPage(), 404);
  const project = await findReporterProject(c.env.DB, contact.project_id);
  const action = `/reporter/stop?t=${encodeURIComponent(c.req.query('t') ?? '')}`;
  return page(stopChoicePage({ action, appName: reporterAppName(project?.name) || 'this app', alreadyStopped: contact.unsubscribed_at !== null }), 200);
}

async function handleStop(c: StopContext): Promise<Response> {
  const contact = await contactForRequest(c);
  if (!contact) return page(stopInvalidPage(), 404);
  let form: Record<string, unknown> = {};
  try {
    form = await c.req.parseBody();
  } catch {
    form = {};
  }
  const oneClick = form['List-Unsubscribe'] === 'One-Click';
  const scope = oneClick ? 'report' : form.scope;
  if (scope !== 'report' && scope !== 'all') return page(stopChoiceMissingPage(), 400);
  const now = new Date().toISOString();
  if (scope === 'all') await suppressReporterAddress(c.env.DB, contact.email_hash, now);
  else await stopReporterContact(c.env.DB, contact.id, now);
  if (oneClick) return new Response(null, { status: 200, headers: { 'Cache-Control': 'no-store' } });
  return page(stopDonePage(scope), 200);
}

export function reporterStopRoutes(): Hono<{ Bindings: Env }> {
  const r = new Hono<{ Bindings: Env }>();
  r.get('/reporter/stop', ipRateLimit, handleStopPage);
  r.post('/reporter/stop', ipRateLimit, handleStop);
  return r;
}
