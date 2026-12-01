import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { boxOf } from './console-helpers';
import type { Box } from './console-helpers';

export type Launcher = 'dino' | 'bubble' | 'pill';

export const LAUNCHERS: Launcher[] = ['dino', 'bubble', 'pill'];

export interface LauncherFit {
  art: Box;
  fab: Box | null;
}

export async function launcherFit(page: Page, value: Launcher): Promise<LauncherFit> {
  const art = page.locator(`#cxw-launcher-${value} .cxw-launcher-art`);
  await art.scrollIntoViewIfNeeded();
  const artBox = await boxOf(art);
  const fab = await art.evaluate((node) => {
    const target = node.firstElementChild?.shadowRoot?.querySelector<HTMLElement>('#fab');
    if (!target) return null;
    const rect = target.getBoundingClientRect();
    return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height };
  });
  return { art: artBox, fab };
}

export function insideBox(inner: Box, outer: Box): boolean {
  return inner.left >= outer.left - 0.5 && inner.right <= outer.right + 0.5 && inner.top >= outer.top - 0.5 && inner.bottom <= outer.bottom + 0.5;
}

export function describeBox(box: Box | null): string {
  return box ? `x ${Math.round(box.left)}..${Math.round(box.right)} y ${Math.round(box.top)}..${Math.round(box.bottom)}` : 'missing';
}

export interface BarHit {
  overlap: boolean;
  onTop: boolean;
  hit: string;
}

export async function paintedUnderBar(page: Page, targetSelector: string, bar: 'status' | 'top'): Promise<BarHit> {
  return page.evaluate(async ({ selector, which }) => {
    const scope = document.getElementById('root')!.shadowRoot!;
    const target = scope.querySelector<HTMLElement>(selector)!;
    target.scrollIntoView({ block: 'center' });
    target.removeAttribute('inert');
    target.style.pointerEvents = 'auto';
    const spacer = document.createElement('div');
    spacer.style.height = '3000px';
    scope.querySelector('main#view')!.append(spacer);
    const candidates = which === 'status' ? ['.cx-status-slot', '.cx-shell > .status-bar', '.cx-tabbar'] : ['.cx-topbar'];
    const barNode = candidates.map((candidate) => scope.querySelector<HTMLElement>(candidate)).find((node) => node !== null && node.getBoundingClientRect().height > 0)!;
    const settle = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const barRect = barNode.getBoundingClientRect();
    const first = target.getBoundingClientRect();
    const wanted = which === 'status' ? barRect.top - first.height * 0.5 : barRect.bottom - first.height * 0.5;
    window.scrollBy(0, first.top - wanted);
    await settle();
    const rect = target.getBoundingClientRect();
    const left = Math.max(rect.left, barRect.left);
    const right = Math.min(rect.right, barRect.right);
    const top = Math.max(rect.top, barRect.top);
    const bottom = Math.min(rect.bottom, barRect.bottom);
    if (right - left < 4 || bottom - top < 4) {
      spacer.remove();
      return { overlap: false, onTop: false, hit: 'no overlap' };
    }
    const hit = scope.elementFromPoint((left + right) / 2, (top + bottom) / 2);
    spacer.remove();
    const onTop = hit !== null && (hit === barNode || barNode.contains(hit));
    return { overlap: true, onTop, hit: hit ? `${hit.tagName.toLowerCase()}.${String(hit.className)}` : 'nothing' };
  }, { selector: targetSelector, which: bar });
}

export async function panelScrolls(page: Page): Promise<boolean> {
  return page.locator('#widget-preview #panel').evaluate((panel) => panel.scrollHeight > panel.clientHeight + 1);
}

export async function issueIds(page: Page, projectId: string, count: number): Promise<string[]> {
  let ids: string[] = [];
  await expect
    .poll(
      async () => {
        const listed = await page.request.get(`/api/issues?project=${projectId}&status=open&perPage=${count}`);
        const body = (await listed.json()) as { items: Array<{ issue_id?: string | null }> };
        ids = body.items.map((item) => item.issue_id ?? '').filter((id) => id !== '');
        return ids.length;
      },
      { timeout: 30_000 }
    )
    .toBe(count);
  return ids;
}

export async function textTops(row: Locator): Promise<{ agent: number; state: number; failed: number | null; agentFirst: boolean }> {
  return row.evaluate((node) => {
    const agent = node.querySelector<HTMLElement>('.agent-chip .agent-name');
    const state = node.querySelector<HTMLElement>('.agent-chip .agent-state');
    const failed = node.querySelector<HTMLElement>('.agent-chip .agent-failed');
    return {
      agent: agent ? agent.getBoundingClientRect().top : -1,
      state: state ? state.getBoundingClientRect().top : -1,
      failed: failed ? failed.getBoundingClientRect().top : null,
      agentFirst: agent !== null && state !== null && (agent.compareDocumentPosition(state) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
    };
  });
}

export type Stage = 'welcome' | 'consent' | 'compose' | 'success';

export const STAGES: Stage[] = ['welcome', 'consent', 'compose', 'success'];

const STAGE_PARTS: Record<Stage, Array<{ name: string; selector: string }>> = {
  welcome: [{ name: 'welcome card', selector: '#welcome' }, { name: 'welcome choices', selector: '#welcome [data-welcome-choice]' }],
  consent: [{ name: 'consent card', selector: '#consent-screen' }, { name: 'consent buttons', selector: '#consent-screen button' }],
  compose: [{ name: 'card', selector: '#panel' }, { name: 'Send', selector: '#submit' }, { name: 'branding', selector: '#branding' }],
  success: [{ name: 'card', selector: '#panel' }, { name: 'thanks line', selector: '#status' }, { name: 'Send', selector: '#submit' }]
};

export async function stagePartsOutside(page: Page, stage: Stage, reachByScrolling: boolean): Promise<string[]> {
  const frame = await boxOf(page.locator('#widget-preview'));
  const outside: string[] = [];
  for (const part of STAGE_PARTS[stage]) {
    const found = await page.locator(`#widget-preview ${part.selector}`).all();
    if (found.length === 0) {
      outside.push(`${part.name} missing`);
      continue;
    }
    for (const node of found) {
      let box = await boxOf(node);
      if (reachByScrolling && !insideBox(box, frame)) {
        await page.locator('#widget-preview #panel').evaluate((panel) => {
          panel.scrollTop = panel.scrollHeight;
        });
        box = await boxOf(node);
      }
      if (box.width < 1 || box.height < 1 || !insideBox(box, frame)) outside.push(`${part.name} ${describeBox(box)} in frame ${describeBox(frame)}`);
    }
  }
  return outside;
}

export async function refuseReportFrom(page: Page, token: string, host: string): Promise<void> {
  const refused = await page.request.post('/api/submit', {
    headers: { 'x-api-key': token, origin: `http://${host}:5173` },
    data: { raw: 'Checkout button does nothing', context: { url: `http://${host}:5173/checkout`, title: 'Checkout', userAgent: 'ua', viewport: { width: 1440, height: 900 }, language: 'en', console: [] }, turnstileToken: 'test-token', hp: '' }
  });
  expect(refused.status(), 'a report from an address the app does not allow is refused').toBeGreaterThanOrEqual(400);
}

export interface ChecklistRow {
  line: string;
  glyphTop: number;
  textTop: number;
  textBottom: number;
  spriteTop: number | null;
}

export async function checklistRows(page: Page): Promise<{ rows: ChecklistRow[]; headTops: number[] }> {
  return page.evaluate(() => {
    const scope = document.getElementById('root')!.shadowRoot!;
    const rows = Array.from(scope.querySelectorAll<HTMLElement>('.cxp-item[data-line]:not(.cxp-next)')).map((row) => {
      const glyph = row.querySelector<HTMLElement>('.cxp-glyph')!.getBoundingClientRect();
      const text = row.querySelector<HTMLElement>('.cxp-text')!.getBoundingClientRect();
      const sprite = row.querySelector<HTMLElement>('.cxp-sprite');
      return { line: row.getAttribute('data-line') ?? '', glyphTop: glyph.top, textTop: text.top, textBottom: text.bottom, spriteTop: sprite ? sprite.getBoundingClientRect().top : null };
    });
    const headTops = Array.from(scope.querySelectorAll<HTMLElement>('.cxp-checklist-head > span')).map((node) => node.getBoundingClientRect().top);
    return { rows, headTops };
  });
}
