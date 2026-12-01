import { expect } from '@playwright/test';
import type { Browser, Locator, Page } from '@playwright/test';
import { boxOf } from './console-helpers';
import type { Box } from './console-helpers';
import { uploadWithTickets } from './upload-ticket-helpers';

export interface DocumentFit {
  scrollHeight: number;
  scrollY: number;
  innerHeight: number;
  shellHeight: number;
  statusBottom: number;
}

export async function documentFit(page: Page): Promise<DocumentFit> {
  return page.evaluate(() => {
    const scope = document.getElementById('root')?.shadowRoot ?? null;
    const shell = scope?.querySelector('.cx-shell') ?? null;
    const status = scope?.querySelector('footer.status-bar') ?? null;
    return {
      scrollHeight: document.documentElement.scrollHeight,
      scrollY: window.scrollY,
      innerHeight: window.innerHeight,
      shellHeight: shell ? shell.getBoundingClientRect().height : -1,
      statusBottom: status ? status.getBoundingClientRect().bottom : -1
    };
  });
}

export async function scrollToEnd(page: Page): Promise<void> {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
}

export function intersects(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

export async function boxesOf(locator: Locator): Promise<Box[]> {
  const count = await locator.count();
  const boxes: Box[] = [];
  for (let index = 0; index < count; index += 1) boxes.push(await boxOf(locator.nth(index)));
  return boxes;
}

export async function toastAvoidsFooter(page: Page, footer: Locator): Promise<void> {
  const toasts = await boxesOf(page.locator('#cx-toasts .toast'));
  if (toasts.length === 0) throw new Error('no toast on screen');
  const bar = await boxOf(footer);
  const buttons = await boxesOf(footer.locator('button'));
  for (const toast of toasts) {
    for (const box of buttons) {
      if (intersects(toast, box)) throw new Error(`toast ${JSON.stringify(toast)} covers a footer button ${JSON.stringify(box)}`);
    }
    if (toast.bottom > bar.top + 0.5) throw new Error(`toast bottom ${toast.bottom} is below the footer top ${bar.top}`);
  }
}

export async function dismissToasts(page: Page): Promise<void> {
  const toasts = page.locator('#cx-toasts .toast');
  for (let attempt = 0; attempt < 6; attempt += 1) {
    if ((await toasts.count()) === 0) return;
    await toasts.first().getByRole('button', { name: 'Dismiss' }).click();
    await page.waitForTimeout(150);
  }
}

const LISTED_ORIGIN = 'http://127.0.0.1:8787';

const APP_CSS = 'body{margin:0;font:15px system-ui,sans-serif;background:#fffaf2;color:#2b2118}header{padding:14px 22px;background:#c2410c;color:#fff;font-weight:600;font-size:17px}main{padding:22px;max-width:560px}h1{font-size:20px;margin:0 0 10px}button{margin-top:18px;padding:10px 18px;background:#c2410c;color:#fff;border:0;border-radius:6px;font:inherit}';

const CONSOLE_ENTRIES = [
  { level: 'warn', text: 'slow request /api/recipes (2.4 s)', time: '2026-10-19T14:02:10.000Z' },
  { level: 'error', text: 'POST /api/recipes 501 Not Implemented', time: '2026-10-19T14:02:11.000Z' },
  { level: 'error', text: 'Uncaught (in promise) Error: save failed', time: '2026-10-19T14:02:11.000Z' }
];

interface RrNode {
  id: number;
  type: number;
  tagName?: string;
  attributes?: Record<string, string>;
  textContent?: string;
  isStyle?: boolean;
  childNodes?: RrNode[];
  name?: string;
  publicId?: string;
  systemId?: string;
}

function replayEvents(): unknown[] {
  const text = (id: number, value: string, isStyle = false): RrNode => ({ id, type: 3, textContent: value, ...(isStyle ? { isStyle: true } : {}) });
  const node = (id: number, tagName: string, attributes: Record<string, string>, childNodes: RrNode[]): RrNode => ({ id, type: 2, tagName, attributes, childNodes });
  const main = node(6, 'main', {}, [node(7, 'h1', {}, [text(8, 'New recipe')]), node(17, 'button', { id: 'save' }, [text(18, 'Save recipe')])]);
  const snapshot: RrNode = {
    id: 1,
    type: 0,
    childNodes: [
      { id: 2, type: 1, name: 'html', publicId: '', systemId: '' },
      node(3, 'html', {}, [node(4, 'head', {}, [node(19, 'style', {}, [text(20, APP_CSS, true)])]), node(5, 'body', {}, [node(21, 'header', {}, [text(22, 'Pocket Recipes')]), main])])
    ]
  };
  const t0 = Date.now() - 90_000;
  const move = (offset: number, x: number, y: number) => ({ type: 3, timestamp: t0 + offset, data: { source: 1, positions: [{ x, y, id: 5, timeOffset: 0 }] } });
  return [
    { type: 4, timestamp: t0, data: { href: 'https://pocket-recipes.example.com/recipes/new', width: 720, height: 440 } },
    { type: 2, timestamp: t0 + 1, data: { node: snapshot, initialOffset: { top: 0, left: 0 } } },
    move(600, 120, 90),
    move(1900, 300, 300),
    move(6400, 340, 400)
  ];
}

async function screenshotPng(browser: Browser): Promise<Buffer> {
  const context = await browser.newContext({ viewport: { width: 720, height: 440 } });
  try {
    const page = await context.newPage();
    await page.setContent(`<style>${APP_CSS}</style><header>Pocket Recipes</header><main><h1>New recipe</h1><button>Save recipe</button></main>`);
    return await page.screenshot({ type: 'png' });
  } finally {
    await context.close();
  }
}

export function testerIp(index: number): string {
  return `203.0.113.${10 + index}`;
}

export async function seedEvidenceReport(browser: Browser, page: Page, token: string, raw: string, index: number): Promise<string> {
  const ip = testerIp(index);
  const png = await screenshotPng(browser);
  const uploaded = await uploadWithTickets(page, token, LISTED_ORIGIN, { screenshot: png, replay: replayEvents() }, ip);
  const submitted = await page.request.post('/api/submit', {
    headers: { 'x-api-key': token, origin: LISTED_ORIGIN, 'cf-connecting-ip': ip },
    data: {
      raw,
      context: {
        url: 'https://pocket-recipes.example.com/recipes/new',
        title: 'New recipe',
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36',
        viewport: { width: 1440, height: 900 },
        language: 'en-US',
        console: CONSOLE_ENTRIES,
        screenshotRef: uploaded.screenshotRef,
        screenshotStatus: 'ok',
        replayRef: uploaded.replayRef
      },
      clientSubmissionId: uploaded.clientSubmissionId,
      grant: uploaded.grant,
      hp: ''
    }
  });
  expect(submitted.status()).toBe(201);
  return ((await submitted.json()) as { id: string }).id;
}

export async function seedPlainReports(page: Page, token: string, texts: string[], from: number, pathOf: (offset: number) => string = (offset) => `/recipes/${offset}`): Promise<void> {
  for (const [offset, raw] of texts.entries()) {
    const submitted = await page.request.post('/api/submit', {
      headers: { 'x-api-key': token, origin: LISTED_ORIGIN, 'cf-connecting-ip': testerIp(from + offset) },
      data: {
        raw,
        context: { url: `https://pocket-recipes.example.com${pathOf(offset)}`, title: 'Recipes', userAgent: 'ua', viewport: { width: 1440, height: 900 }, language: 'en', console: [] },
        turnstileToken: 'test-token',
        hp: ''
      }
    });
    expect(submitted.status()).toBe(201);
  }
}

export interface Spacing {
  chPx: number;
  pathToAgo: number | null;
  agoWrapped: boolean;
  agoAtLineStart: boolean;
  metaClip: string;
  chipLabelToAgent: number | null;
}

export async function separatorSpacing(row: Locator): Promise<Spacing> {
  return row.evaluate((node) => {
    const meta = node.querySelector<HTMLElement>('.cxi-meta')!;
    const probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;visibility:hidden;width:1ch;height:1px';
    meta.append(probe);
    const chPx = probe.getBoundingClientRect().width;
    probe.remove();
    const metaBox = meta.getBoundingClientRect();
    const path = meta.querySelector<HTMLElement>('.cxi-path');
    const ago = meta.querySelector<HTMLElement>('.cxi-ago')!;
    const agoBox = ago.getBoundingClientRect();
    const pathBox = path?.getBoundingClientRect() ?? null;
    const sub = meta.querySelector<HTMLElement>('.agent-sub:not(.agent-failed)');
    const label = sub?.previousElementSibling ?? null;
    const sameLine = pathBox !== null && Math.abs(pathBox.top - agoBox.top) < 4;
    return {
      chPx,
      pathToAgo: sameLine && pathBox ? agoBox.left - pathBox.right : null,
      agoWrapped: pathBox !== null && !sameLine,
      agoAtLineStart: Math.abs(agoBox.left - metaBox.left) < 0.5,
      metaClip: getComputedStyle(meta).overflowX,
      chipLabelToAgent: sub && label && Math.abs(sub.getBoundingClientRect().top - label.getBoundingClientRect().top) < 4 ? sub.getBoundingClientRect().left - label.getBoundingClientRect().right : null
    };
  });
}

export async function waitForIssues(page: Page, projectId: string, count: number): Promise<void> {
  await expect
    .poll(
      async () => {
        const response = await page.request.get('/api/issues', { params: { project: projectId, perPage: '100' } });
        if (response.status() !== 200) return -1;
        const body = (await response.json()) as { items: Array<{ issue_id: string | null }> };
        return body.items.filter((item) => item.issue_id !== null).length;
      },
      { timeout: 60_000, intervals: [500], message: `${count} grouped issues` }
    )
    .toBe(count);
}
