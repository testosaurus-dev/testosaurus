import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

export async function recordFixAs(page: Page, key: string, issueId: string, failingCheck: boolean): Promise<void> {
  const base = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${key}`, 'mcp-protocol-version': '2025-06-18' };
  const call = async (id: number, method: string, params: Record<string, unknown>): Promise<{ error?: unknown; result?: { isError?: boolean } }> => {
    const response = await page.request.post('/mcp', { headers: base, data: { jsonrpc: '2.0', id, method, params } });
    expect(response.status()).toBe(200);
    const raw = await response.text();
    const line = raw.match(/^data: (.*)$/m);
    return JSON.parse(line ? line[1] : raw);
  };
  await call(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'smoke-agent', version: '1' } });
  const recorded = await call(2, 'tools/call', {
    name: 'record_fix',
    arguments: {
      issueId,
      state: 'proposed',
      summary: 'Guarded the handler and added a regression test for the empty cart.',
      prUrl: 'https://github.com/example-org/shop/pull/14',
      commit: '3fa9c21',
      tests: failingCheck ? [{ command: 'npm test', passed: true, note: '14 passed' }, { command: 'npm run lint', passed: false, note: '1 error' }] : [{ command: 'npm test', passed: true, note: '14 passed' }]
    }
  });
  expect(recorded.error).toBeUndefined();
  expect(recorded.result?.isError).not.toBe(true);
}

export interface ChipFit {
  name: string;
  clipped: boolean;
  outside: boolean;
}

export async function inboxChipFits(page: Page): Promise<ChipFit[]> {
  return page.evaluate(() => {
    const scope = document.getElementById('root')!.shadowRoot!;
    return Array.from(scope.querySelectorAll<HTMLElement>('.cxi-row .agent-chip .agent-name')).map((name) => {
      const row = name.closest<HTMLElement>('.cxi-row')!.getBoundingClientRect();
      const rect = name.getBoundingClientRect();
      const cut = name.scrollWidth > name.clientWidth + 1;
      let ancestorCuts = false;
      for (let node: HTMLElement | null = name.parentElement; node && node !== name.closest('.cxi-row'); node = node.parentElement) {
        const style = getComputedStyle(node);
        if ((style.overflowX === 'hidden' || style.overflowX === 'clip') && node.scrollWidth > node.clientWidth + 1) ancestorCuts = true;
      }
      return { name: name.textContent ?? '', clipped: cut || ancestorCuts, outside: rect.right > row.right + 1 };
    });
  });
}

export async function widgetTopGap(page: Page): Promise<{ gap: number; frame: number }> {
  return page.evaluate(() => {
    const scope = document.getElementById('root')!.shadowRoot!;
    const frame = scope.querySelector<HTMLElement>('#widget-preview')!;
    const box = frame.getBoundingClientRect();
    const tops = Array.from(frame.firstElementChild!.shadowRoot!.querySelectorAll<HTMLElement>('#welcome, #panel'))
      .filter((node) => node.getBoundingClientRect().height > 0)
      .map((node) => node.getBoundingClientRect().top);
    return { gap: Math.min(...tops) - box.top, frame: box.height };
  });
}

export async function underlineInk(page: Page, link: Locator): Promise<{ rows: number; width: number }> {
  const box = await link.boundingBox();
  expect(box).not.toBeNull();
  const clip = { x: Math.floor(box!.x), y: Math.floor(box!.y), width: Math.ceil(box!.width), height: Math.ceil(box!.height) + 8 };
  const png = await page.screenshot({ clip });
  return page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const light = (x: number, y: number): number => {
      const at = (y * canvas.width + x) * 4;
      return 0.299 * data[at] + 0.587 * data[at + 1] + 0.114 * data[at + 2];
    };
    const background = light(canvas.width - 1, canvas.height - 1);
    let rows = 0;
    for (let y = 0; y < canvas.height; y += 1) {
      let ink = 0;
      for (let x = 0; x < canvas.width; x += 1) if (Math.abs(light(x, y) - background) > 80) ink += 1;
      if (ink / canvas.width >= 0.8) rows += 1;
    }
    return { rows, width: canvas.width };
  }, png.toString('base64'));
}
