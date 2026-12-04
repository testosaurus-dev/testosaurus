import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { distilledReportSchema } from '@testosaurus/shared';
import type { D1Database } from '@cloudflare/workers-types';
import { deliverDistillFailedWebhook, deliverWebhook, deliverWebhookTest, signPayload } from './notify';
import { createTestD1, seedUser } from './test-env';
import type { Env } from './types';

const html = readFileSync(fileURLToPath(new URL('../docs-src/article/webhooks.html', import.meta.url)), 'utf8');

function unescapeHtml(value: string): string {
  return value.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}

const text = unescapeHtml(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ');

function codeBlocks(language: string): string[] {
  const blocks: string[] = [];
  const pattern = /<div class="code-block">\s*<div class="code-header"><span>([^<]*)<\/span>[\s\S]*?<pre><code>([\s\S]*?)<\/code><\/pre>/g;
  for (const match of html.matchAll(pattern)) {
    if (match[1] === language) blocks.push(unescapeHtml(match[2]));
  }
  return blocks;
}

const examples = codeBlocks('json').map((block) => JSON.parse(block) as Record<string, unknown>);

function examplesFor(event: string): Array<Record<string, unknown>> {
  return examples.filter((example) => example.event === event);
}

const report = { title: 'Checkout broken', category: 'bug' as const, severity: 'high' as const, summary: 'Could not pay', steps: ['Click pay'] };

async function sentPayloads(): Promise<Record<string, Array<Record<string, unknown>>>> {
  const db: D1Database = await createTestD1();
  const ownerId = await seedUser(db, 'docs-owner@x.test', 'password123', 'Owner');
  const now = new Date().toISOString();
  await db.prepare('INSERT INTO projects (id, owner_id, name, created_at, webhook_url, webhook_secret) VALUES (?, ?, ?, ?, ?, ?)')
    .bind('p1', ownerId, 'Demo', now, 'https://hook.example.com/in', 'a2V5')
    .run();
  for (const id of ['sub1', 'sub2']) {
    await db.prepare('INSERT INTO submissions (id, project, client_key, raw, context, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(id, 'p1', 'tok', 'raw', '{}', now).run();
  }
  const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  const env = { DB: db, SCREENSHOTS: {} } as unknown as Env;
  await deliverWebhook(env, 'sub1', 'issue1', report);
  await deliverWebhook(env, 'sub2', 'issue1', null);
  await deliverDistillFailedWebhook(env, 'sub1', 'issue1');
  const payloads = fetchMock.mock.calls.map((call) => JSON.parse((call[1] as RequestInit).body as string) as Record<string, unknown>);
  const byEvent: Record<string, Array<Record<string, unknown>>> = {};
  for (const payload of payloads) (byEvent[String(payload.event)] ??= []).push(payload);
  return byEvent;
}

describe('webhook documentation', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows a report example, a null example and a failure example that parse', () => {
    expect(examplesFor('submission.new').length).toBeGreaterThanOrEqual(2);
    expect(examplesFor('submission.distill_failed')).toHaveLength(1);
    expect(examplesFor('submission.new').some((example) => example.distilled === null)).toBe(true);
    expect(html).toContain('"distilled": null');
  });

  it('documents the same top-level keys the server sends', async () => {
    const sent = await sentPayloads();
    for (const event of ['submission.new', 'submission.distill_failed']) {
      const sentKeys = Object.keys(sent[event][0]).sort();
      for (const example of examplesFor(event)) expect(Object.keys(example).sort(), event).toEqual(sentKeys);
    }
  });

  it('documents the test event with the keys the server sends and says it is signed like every delivery', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await deliverWebhookTest('https://hook.example.com/in', 'a2V5');
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    const sent = JSON.parse(init.body as string) as Record<string, unknown>;
    expect((init.headers as Record<string, string>)['x-testosaurus-signature']).toBe(await signPayload('a2V5', init.body as string));
    const documented = examplesFor('webhook.test');
    expect(documented).toHaveLength(1);
    expect(Object.keys(documented[0]).sort()).toEqual(Object.keys(sent).sort());
    expect(Number.isNaN(Date.parse(documented[0].ts as string))).toBe(false);
    expect(text).toMatch(/same x-testosaurus-signature header/);
    expect(text).toMatch(/same 10 second timeout as every other delivery/);
    expect(text).toMatch(/carries no report/);
  });

  it('says a secret is generated and used as plain text, and describes the test button and its limits', () => {
    expect(text).toMatch(/Testosaurus generates the signing secret the first time you save a webhook URL/);
    expect(text).toMatch(/secret typed in earlier is still used as it is stored/);
    expect(text).toMatch(/used as plain text/);
    expect(text).not.toMatch(/as you typed it/);
    expect(text).toContain('send test');
    expect(text).toContain('five tests');
    expect(text).toContain('10-minute window');
    expect(text).toContain('not followed');
  });

  it('documents a distilled report that the shared schema accepts', () => {
    const withReport = examplesFor('submission.new').find((example) => example.distilled !== null);
    expect(distilledReportSchema.safeParse(withReport?.distilled).success).toBe(true);
  });

  it('names both events, the signature header and the algorithm', () => {
    expect(text).toContain('submission.new');
    expect(text).toContain('submission.distill_failed');
    expect(text).toContain('x-testosaurus-signature');
    expect(text).toContain('HMAC-SHA256');
    expect(text).toMatch(/lowercase hex/i);
    expect(text).toContain('timingSafeEqual');
    expect(codeBlocks('js').join('\n')).toContain('timingSafeEqual');
  });

  it('describes the delivery semantics and the toggles', () => {
    expect(text).toMatch(/at most once/i);
    expect(text).toMatch(/10 second timeout/i);
    expect(text).toMatch(/no retries/i);
    expect(text).toContain('Send a webhook for new reports');
    expect(text).toContain('Send a webhook when analysis fails');
    expect(text).toContain('Email me about critical and high issues');
    expect(text).toMatch(/workspace owner/i);
  });

  it('documents the every-report email and how it relates to the high-severity email', () => {
    expect(text).toContain('Email me about every new report');
    expect(text).toMatch(/on by default/);
    expect(text).toContain('20 emails an hour per app');
    expect(text).toContain('more reports are arriving');
    expect(text).toMatch(/replaces the separate critical and high email/);
    expect(text).toMatch(/With Email me about every new report off, Testosaurus emails the workspace owner/);
  });

  it('says which failures send the failure event and that a failed report is still announced once', () => {
    expect(text).toMatch(/dead-letter queue/i);
    expect(text).toMatch(/Re-analyze that fails/i);
    expect(text).toMatch(/also gets a submission\.new with distilled set to null/i);
    expect(text).toMatch(/never sends another submission\.new/i);
  });

  it('uses the product spelling', () => {
    expect(text).not.toMatch(/\b(re-)?analys(ed|ing)\b|serialis/i);
  });

  it('points chat tools at a relay and trackers at integrations', () => {
    expect(text).toMatch(/relay/i);
    expect(text).toContain('settings → integrations');
    expect(text).not.toContain('Connections');
    expect(text.toLowerCase()).not.toContain('incoming webhook');
    expect(text).not.toContain('Slack incoming');
  });

  it('no longer documents the old payload or the contact address', () => {
    expect(html).not.toContain('"context"');
    expect(text).not.toContain('contact address');
  });
});
