// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { IssueReportersBlock } from './console-issue-reporters';
import type { IssueReporters } from './reporters-api';

const ISSUE = 'i1';

let mountIssueReporters: typeof import('./console-issue-reporters').mountIssueReporters;

beforeAll(async () => {
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  ({ mountIssueReporters } = await import('./console-issue-reporters'));
});

interface Call {
  method: string;
  path: string;
  body: unknown;
}

let calls: Call[] = [];
let block: IssueReportersBlock | null = null;
let controller = new AbortController();

function answer(status: number, data: unknown): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
}

function stub(routes: { get: () => IssueReporters | { status: number; body: unknown }; post?: () => Response }): void {
  calls = [];
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url, 'http://localhost');
    const method = init?.method ?? 'GET';
    calls.push({ method, path: url.pathname, body: typeof init?.body === 'string' ? JSON.parse(init.body) : null });
    if (method === 'POST') return routes.post?.() ?? answer(200, { sent: 2, skipped: 0 });
    const result = routes.get();
    return 'status' in result ? answer(result.status, result.body) : answer(200, result);
  }) as typeof fetch;
}

const REPORTERS: IssueReporters = {
  reporters: [
    { id: 'r1', maskedEmail: 'a***@example.com', reportedAt: '2026-12-01T10:00:00Z', status: 'active', fixedNoticeSentAt: null },
    { id: 'r2', maskedEmail: 'b***@example.com', reportedAt: '2026-12-02T10:00:00Z', status: 'stopped', fixedNoticeSentAt: '2026-12-03T10:00:00Z' },
    { id: 'r3', maskedEmail: 'c***@example.com', reportedAt: '2026-12-02T11:00:00Z', status: 'active', fixedNoticeSentAt: null }
  ],
  messages: [
    { batchId: 'b1', kind: 'ack', sentAt: '2026-12-01T10:00:05Z', sentBy: null, body: null, recipients: 1 },
    { batchId: 'b2', kind: 'reply', sentAt: '2026-12-02T12:00:00Z', sentBy: 'Dani', body: 'We are on it.\n<b>soon</b>', recipients: 2 },
    { batchId: 'b3', kind: 'fixed', sentAt: '2026-12-03T10:00:00Z', sentBy: null, body: null, recipients: 1 }
  ],
  replyTo: 'dev@example.com',
  repliesLeftToday: 9
};

const settle = async (): Promise<void> => {
  for (let i = 0; i < 40; i += 1) await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
};

async function mount(toast = vi.fn(), onAuthError = vi.fn()): Promise<{ root: HTMLElement; toast: ReturnType<typeof vi.fn>; onAuthError: ReturnType<typeof vi.fn> }> {
  controller = new AbortController();
  block = mountIssueReporters({ issueId: ISSUE, signal: controller.signal, onAuthError, toast });
  document.body.append(block.element);
  await settle();
  return { root: block.element, toast, onAuthError };
}

const text = (node: Element | null | undefined): string => (node?.textContent ?? '').replace(/\s+/g, ' ').trim();
const buttonNamed = (root: HTMLElement, label: string): HTMLButtonElement => Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find((item) => text(item).startsWith(label))!;

function typeReply(root: HTMLElement, value: string): HTMLTextAreaElement {
  const field = root.querySelector<HTMLTextAreaElement>('textarea')!;
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  return field;
}

afterEach(() => {
  controller.abort();
  block?.destroy();
  block?.element.remove();
  block = null;
  document.body.querySelectorAll(':scope > :not(#root)').forEach((node) => node.remove());
});

describe('issue reporters block', () => {
  it('renders nothing when there are no reporters and no messages', async () => {
    stub({ get: () => ({ reporters: [], messages: [], replyTo: null, repliesLeftToday: 10 }) });
    const { root } = await mount();
    expect(root.hidden).toBe(true);
  });

  it('renders nothing when the request fails', async () => {
    stub({ get: () => ({ status: 500, body: { error: 'down' } }) });
    const { root } = await mount();
    expect(root.hidden).toBe(true);
  });

  it('hands an expired session to the shell', async () => {
    stub({ get: () => ({ status: 401, body: { error: 'unauthorized' } }) });
    const { onAuthError } = await mount();
    expect(onAuthError).toHaveBeenCalledTimes(1);
  });

  it('shows the count of active reporters, masked addresses, the stopped tag and the fixed date', async () => {
    stub({ get: () => REPORTERS });
    const { root } = await mount();
    expect(root.hidden).toBe(false);
    expect(text(root.querySelector('h3'))).toBe('Reporters');
    expect(text(root.querySelector('.cxs-rp-summary'))).toBe('2 asked to hear back');
    const rows = Array.from(root.querySelectorAll('.cxs-rp-row'));
    expect(rows).toHaveLength(3);
    expect(text(rows[0])).toContain('a***@example.com');
    expect(text(rows[1])).toContain('stopped');
    expect(text(rows[1])).toMatch(/fixed email sent/);
    expect(text(rows[0])).not.toContain('stopped');
    expect(calls[0].path).toBe(`/api/issues/${ISSUE}/reporters`);
  });

  it('lists the timeline newest first with the reply body as plain text', async () => {
    stub({ get: () => REPORTERS });
    const { root } = await mount();
    const heads = Array.from(root.querySelectorAll('.cxs-rp-message-head')).map((node) => text(node));
    expect(heads[0]).toMatch(/^Fixed email sent · /);
    expect(heads[1]).toMatch(/^Reply from Dani · /);
    expect(heads[2]).toMatch(/^Confirmation sent · /);
    const body = root.querySelector('.cxs-rp-message-body')!;
    expect(body.textContent).toBe('We are on it.\n<b>soon</b>');
    expect(body.querySelector('b')).toBeNull();
  });

  it('disables Reply by email with the reason when nobody asked to hear back', async () => {
    stub({ get: () => ({ ...REPORTERS, reporters: [REPORTERS.reporters[1]] }) });
    const { root } = await mount();
    const reply = buttonNamed(root, 'Reply by email');
    expect(text(root.querySelector('.cxs-rp-summary'))).toBe('0 asked to hear back');
    expect(reply.disabled).toBe(true);
    expect(reply.title).toBe('Nobody on this issue asked to hear back.');
  });

  it('opens an inline composer with the helper text and a 5,000 character counter', async () => {
    stub({ get: () => REPORTERS });
    const { root } = await mount();
    const composer = root.querySelector<HTMLElement>('.cxs-rp-composer')!;
    expect(composer.hidden).toBe(true);
    buttonNamed(root, 'Reply by email').click();
    expect(composer.hidden).toBe(false);
    expect(text(composer.querySelector('label'))).toBe('Your reply');
    expect(text(composer.querySelector('.cxs-rp-help'))).toBe('Sends one email to each of the 2 reporters. They can answer you at dev@example.com.');
    expect(text(composer.querySelector('.cxs-rp-count'))).toBe('0 / 5000');
    expect(composer.querySelector('textarea')!.getAttribute('maxlength')).toBe('5000');
    expect(buttonNamed(root, 'Send reply').disabled).toBe(true);
    typeReply(root, 'Hello');
    expect(text(composer.querySelector('.cxs-rp-count'))).toBe('5 / 5000');
    expect(buttonNamed(root, 'Send reply').disabled).toBe(false);
  });

  it('cancels and discards the draft', async () => {
    stub({ get: () => REPORTERS });
    const { root } = await mount();
    buttonNamed(root, 'Reply by email').click();
    typeReply(root, 'Hello');
    buttonNamed(root, 'cancel').click();
    expect(root.querySelector<HTMLElement>('.cxs-rp-composer')!.hidden).toBe(true);
    expect(root.querySelector('textarea')!.value).toBe('');
  });

  it('sends the reply, toasts the count, closes the composer and reloads the timeline', async () => {
    let state = REPORTERS;
    stub({
      get: () => state,
      post: () => {
        state = { ...REPORTERS, messages: [...REPORTERS.messages, { batchId: 'b4', kind: 'reply', sentAt: '2026-12-04T09:00:00Z', sentBy: 'You', body: 'Fixed in 1.2', recipients: 2 }] };
        return answer(200, { sent: 2, skipped: 0 });
      }
    });
    const { root, toast } = await mount();
    buttonNamed(root, 'Reply by email').click();
    typeReply(root, '  Fixed in 1.2  ');
    root.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await settle();
    const post = calls.find((call) => call.method === 'POST')!;
    expect(post.path).toBe(`/api/issues/${ISSUE}/reporter-replies`);
    expect(post.body).toEqual({ body: 'Fixed in 1.2' });
    expect(toast).toHaveBeenCalledWith('Reply sent to 2 reporters.', 'done');
    expect(root.querySelector<HTMLElement>('.cxs-rp-composer')!.hidden).toBe(true);
    expect(text(root.querySelector('.cxs-rp-message-head'))).toMatch(/^Reply from You · /);
  });

  it('says reporter in the singular for one recipient', async () => {
    stub({ get: () => REPORTERS, post: () => answer(200, { sent: 1, skipped: 1 }) });
    const { root, toast } = await mount();
    buttonNamed(root, 'Reply by email').click();
    typeReply(root, 'Hi');
    root.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await settle();
    expect(toast).toHaveBeenCalledWith('Reply sent to 1 reporter.', 'done');
  });

  it.each([
    [409, 'These reporters already have a reply in progress.'],
    [429, 'You have sent the most replies allowed today.']
  ])('shows the server message for a %s inline and keeps the draft', async (status, message) => {
    stub({ get: () => REPORTERS, post: () => answer(status, { error: message }) });
    const { root, toast } = await mount();
    buttonNamed(root, 'Reply by email').click();
    typeReply(root, 'Hello there');
    root.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await settle();
    expect(text(root.querySelector('.cxs-rp-error'))).toBe(message);
    expect(root.querySelector('.cxs-rp-error')!.getAttribute('role')).toBe('alert');
    expect(root.querySelector('textarea')!.value).toBe('Hello there');
    expect(root.querySelector<HTMLElement>('.cxs-rp-composer')!.hidden).toBe(false);
    expect(toast).not.toHaveBeenCalled();
  });

  it('closes the composer with Escape', async () => {
    stub({ get: () => REPORTERS });
    const { root } = await mount();
    buttonNamed(root, 'Reply by email').click();
    root.querySelector('textarea')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(root.querySelector<HTMLElement>('.cxs-rp-composer')!.hidden).toBe(true);
  });
});
