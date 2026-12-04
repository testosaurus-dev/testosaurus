// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultWidgetTheme } from '@testosaurus/shared';
import type { WidgetTheme } from '@testosaurus/shared';
import { createFixture, PROJECT, settle, settleFake } from './console-test-kit';
import type { Fixture } from './console-test-kit';
import { mountScreenForTest } from './console-screen-test-kit';
import type { ScreenTest, ScreenTestOptions } from './console-screen-test-kit';

const SEARCH = '?ui=console&view=settings&section=widget&project=p1';

let current: ScreenTest | null = null;

afterEach(async () => {
  vi.useRealTimers();
  await current?.destroy();
  current = null;
});

type Plan = 'free' | 'pro' | 'enterprise';

function theme(over: Partial<WidgetTheme> = {}): WidgetTheme {
  return { ...defaultWidgetTheme, ...over, tags: (over.tags ?? defaultWidgetTheme.tags).map((item) => ({ ...item })) };
}

interface FixtureOptions {
  plan?: Plan;
  stored?: WidgetTheme;
  showBranding?: boolean;
  role?: 'owner' | 'member';
}

function fixtureOf(options: FixtureOptions = {}): Fixture {
  const plan = options.plan ?? 'free';
  const fixture = createFixture({ projects: [{ ...PROJECT, widgetTheme: options.stored ?? theme(), ...(options.showBranding === undefined ? {} : { showBranding: options.showBranding }) }] });
  fixture.access = { ...fixture.access, access: { effectivePlan: plan, kind: plan === 'free' ? 'standard' : 'paid' }, workspaceRole: options.role ?? 'owner' };
  let stored = options.stored ?? theme();
  fixture.route = ({ method, url, body }) => {
    if (method === 'PATCH' && url.pathname === '/api/projects/p1') {
      const patch = (body as { widgetTheme?: Partial<WidgetTheme> }).widgetTheme ?? {};
      stored = { ...stored, ...patch };
      return { status: 200, data: { ok: true, widgetTheme: stored } };
    }
    return undefined;
  };
  return fixture;
}

async function mount(fixture: Fixture, options: ScreenTestOptions = {}): Promise<ScreenTest> {
  current = await mountScreenForTest(async () => (await import('./console-settings-widget')).widgetScreen, { search: SEARCH, fixture, ...options });
  return current;
}

function text(node: Element | null | undefined): string {
  return (node?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function byId<T extends HTMLElement = HTMLElement>(test: ScreenTest, id: string): T {
  return test.root.getElementById(id) as T;
}

function swatch(test: ScreenTest, color = '#22d3ee'): HTMLButtonElement {
  return test.root.querySelector<HTMLButtonElement>(`.cxw-swatch[data-color="${color}"]`)!;
}

function type(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function previewHtml(test: ScreenTest): string {
  return test.root.querySelector('#widget-preview')?.firstElementChild?.shadowRoot?.innerHTML ?? '';
}

function tabButton(test: ScreenTest, id: string): HTMLButtonElement {
  return byId<HTMLButtonElement>(test, `cxw-tab-${id}`);
}

function select(test: ScreenTest, id: string): void {
  tabButton(test, id).click();
}

function segment(test: ScreenTest, group: string, label: string): HTMLButtonElement {
  const root = test.root.querySelector(`[role="group"][aria-label="${group}"]`)!;
  return Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find((node) => text(node) === label)!;
}

function patches(test: ScreenTest): Array<{ widgetTheme: Partial<WidgetTheme>; showBranding?: boolean }> {
  return test.fixture.requests.filter((request) => request.method === 'PATCH').map((request) => request.body as { widgetTheme: Partial<WidgetTheme>; showBranding?: boolean });
}

function proTags(test: ScreenTest): string[] {
  return Array.from(test.root.querySelectorAll('.cxw-label .tag')).map((node) => text(node));
}

describe('widget page frame', () => {
  it('shows the console header, the four tabs, the editor and the live preview', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    const page = test.root.querySelector('.cx-page')!;
    expect(page.classList.contains('cxw-page')).toBe(true);
    expect(text(page.querySelector('h1.ui-page-title'))).toBe('›widget');
    expect(text(page.querySelector('.ui-page-scope'))).toBe('this app · demo');
    expect(Array.from(page.querySelectorAll('[role="tab"]')).map((node) => text(node))).toEqual(['launcher', 'appearance', 'wording', 'capture']);
    expect(page.querySelector('#widget-preview')).not.toBeNull();
    expect(previewHtml(test)).toContain('panel');
    expect(page.querySelector('#widget-section')).toBeNull();
    expect(page.querySelector('.settings-tabs')).toBeNull();
    const { widgetScreen } = await import('./console-settings-widget');
    expect(widgetScreen?.needsProject).toBe(true);
  });

  it('shows a retryable error when the app list does not load', async () => {
    const fixture = fixtureOf();
    fixture.failPaths = ['/api/projects'];
    const test = await mount(fixture);
    expect(test.root.querySelector('.load-error')).not.toBeNull();
    expect(test.root.querySelector('#cxw-editor')).toBeNull();
  });

  it('hands an expired session to the shell', async () => {
    const fixture = fixtureOf();
    fixture.route = ({ url }) => (url.pathname === '/api/projects' ? { status: 401, data: { error: 'unauthorized' } } : undefined);
    const test = await mount(fixture);
    expect(test.calls.authErrors).toBeGreaterThan(0);
  });

  it('shows a neutral error with retry instead of Free gating when the plan cannot be loaded', async () => {
    const fixture = fixtureOf({ plan: 'pro' });
    let failing = true;
    const route = fixture.route;
    fixture.access = { ...fixture.access, access: null };
    fixture.route = (request) => {
      if (request.url.pathname === '/api/account/access' && failing) return { status: 500, data: { error: 'down' } };
      if (request.url.pathname === '/api/account/access') return { status: 200, data: { ...fixture.access, access: { effectivePlan: 'pro', kind: 'paid' } } };
      return route?.(request);
    };
    const test = await mount(fixture);
    expect(test.root.querySelector('.load-error')).not.toBeNull();
    expect(test.root.querySelector('.cxw-label .tag')).toBeNull();
    expect(test.root.querySelector('#cxw-editor')).toBeNull();
    failing = false;
    test.root.querySelector<HTMLButtonElement>('.load-error button')!.click();
    await settle(6);
    expect(test.root.querySelector('#cxw-editor')).not.toBeNull();
  });

  it('reads the plan from the account when the shell has none', async () => {
    const fixture = fixtureOf({ plan: 'free' });
    const route = fixture.route;
    fixture.access = { ...fixture.access, access: null };
    fixture.route = (request) => (request.url.pathname === '/api/account/access' ? { status: 200, data: { ...fixture.access, access: { effectivePlan: 'free', kind: 'standard' } } } : route?.(request));
    const test = await mount(fixture);
    expect(proTags(test)).toContain('[pro]');
    expect(test.fixture.requests.some((request) => request.url === '/api/account/access')).toBe(true);
  });

  it('uses no word "project" in its text', async () => {
    const test = await mount(fixtureOf({ plan: 'free' }));
    expect(text(test.root.querySelector('.cx-page'))).not.toMatch(/project/i);
    expect(test.root.querySelector('.cx-page')!.innerHTML.replace(/id="[^"]*"|class="[^"]*"|href="[^"]*"/g, '')).not.toMatch(/project/i);
  });
});

describe('tabs', () => {
  it('moves with the arrow keys, Home and End with roving focus', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    const press = (node: HTMLElement, key: string): void => {
      node.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    };
    expect(tabButton(test, 'launcher').getAttribute('aria-selected')).toBe('true');
    expect(tabButton(test, 'appearance').getAttribute('tabindex')).toBe('-1');
    press(tabButton(test, 'launcher'), 'ArrowRight');
    expect(tabButton(test, 'appearance').getAttribute('aria-selected')).toBe('true');
    expect(byId(test, 'cxw-panel-appearance').hidden).toBe(false);
    expect(byId(test, 'cxw-panel-launcher').hidden).toBe(true);
    press(tabButton(test, 'appearance'), 'End');
    expect(tabButton(test, 'capture').getAttribute('aria-selected')).toBe('true');
    press(tabButton(test, 'capture'), 'ArrowRight');
    expect(tabButton(test, 'launcher').getAttribute('aria-selected')).toBe('true');
    press(tabButton(test, 'launcher'), 'ArrowLeft');
    expect(tabButton(test, 'capture').getAttribute('aria-selected')).toBe('true');
    press(tabButton(test, 'capture'), 'Home');
    expect(tabButton(test, 'launcher').getAttribute('aria-selected')).toBe('true');
  });

  it('sets the preview stage to consent when capture opens', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    expect(segment(test, 'preview stage', 'compose').getAttribute('aria-pressed')).toBe('true');
    select(test, 'capture');
    expect(segment(test, 'preview stage', 'consent').getAttribute('aria-pressed')).toBe('true');
    expect(segment(test, 'preview stage', 'compose').getAttribute('aria-pressed')).toBe('false');
  });
});

describe('launcher and appearance controls', () => {
  it('changes the launcher and the position, the caption and the preview with them', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    const bubble = byId(test, 'cxw-launcher-bubble');
    expect(bubble.getAttribute('aria-pressed')).toBe('false');
    bubble.click();
    expect(bubble.getAttribute('aria-pressed')).toBe('true');
    expect(byId(test, 'cxw-launcher-dino').getAttribute('aria-pressed')).toBe('false');
    expect(text(test.root.querySelector('.cxw-caption'))).toBe('Bubble launcher · bottom right · dark surface');
    segment(test, 'position', 'left').click();
    expect(segment(test, 'position', 'left').getAttribute('aria-pressed')).toBe('true');
    expect(text(test.root.querySelector('.cxw-caption'))).toBe('Bubble launcher · bottom left · dark surface');
    expect(byId(test, 'cxw-launcher-dino').querySelector('.cxw-launcher-art')!.hasAttribute('inert')).toBe(true);
    expect(test.root.querySelector('.cxw-card-draft, .cxw-draft')).not.toBeNull();
  });

  it('changes the surface and renders the preview from the draft', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    const before = previewHtml(test);
    segment(test, 'surface', 'light').click();
    expect(segment(test, 'surface', 'light').getAttribute('aria-pressed')).toBe('true');
    expect(text(test.root.querySelector('.cxw-caption'))).toContain('light surface');
    expect(previewHtml(test)).not.toBe(before);
  });

  it('updates the preview accent from a swatch and from a valid hex, case-insensitively', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    expect(swatch(test, '#4ade80').getAttribute('aria-pressed')).toBe('true');
    swatch(test).click();
    expect(swatch(test).getAttribute('aria-pressed')).toBe('true');
    expect(swatch(test, '#4ade80').getAttribute('aria-pressed')).toBe('false');
    expect(byId<HTMLInputElement>(test, 'cxw-hex').value).toBe('#22d3ee');
    expect(previewHtml(test).toLowerCase()).toContain('#22d3ee');
    type(byId<HTMLInputElement>(test, 'cxw-hex'), '#A78BFA');
    expect(swatch(test, '#a78bfa').getAttribute('aria-pressed')).toBe('true');
    expect(text(byId(test, 'cxw-hex-error'))).toBe('');
  });

  it('rejects an invalid hex without touching the draft', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    type(byId<HTMLInputElement>(test, 'cxw-hex'), '#12');
    expect(text(byId(test, 'cxw-hex-error'))).toContain('Use a 6-digit hex color like #4ade80');
    expect(swatch(test, '#4ade80').getAttribute('aria-pressed')).toBe('true');
    expect(byId<HTMLButtonElement>(test, 'cxw-save').disabled).toBe(true);
    expect(test.root.querySelector<HTMLElement>('#cxw-editor')!.dataset.dirty).toBe('false');
  });

  it('gives an owner the branding toggle and a member the owner note', async () => {
    const owner = await mount(fixtureOf({ plan: 'pro' }));
    expect(byId(owner, 'cxw-branding')).not.toBeNull();
    expect(text(owner.root.querySelector('.cxk-toggle-label'))).toBe('show “Powered by Testosaurus”');
    expect(owner.root.getElementById('cxw-branding-owner-note')).toBeNull();
    const member = await mount(fixtureOf({ plan: 'pro', role: 'member' }));
    expect(member.root.getElementById('cxw-branding')).toBeNull();
    expect(text(member.root.getElementById('cxw-branding-owner-note'))).toBe('The “Powered by Testosaurus” badge is managed by the workspace owner.');
    expect(text(member.root.querySelector('.cx-page'))).not.toContain('show “Powered by Testosaurus”');
  });
});

describe('wording and feedback tags', () => {
  it('shows the four wording fields with their limits', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    const limits = ['cxw-title', 'cxw-placeholder', 'cxw-welcome', 'cxw-button-label'].map((id) => byId<HTMLInputElement>(test, id).maxLength);
    expect(limits).toEqual([60, 200, 120, 30]);
    expect(Array.from(test.root.querySelectorAll('#cxw-panel-wording .ui-field-label')).map((node) => text(node))).toEqual(['title', 'placeholder', 'welcome message', 'button label', 'tag label']);
  });

  it('shows an inline error and disables save while a wording field is empty, with the hint', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    const title = byId<HTMLInputElement>(test, 'cxw-title');
    type(title, 'New title');
    expect(byId<HTMLButtonElement>(test, 'cxw-save').disabled).toBe(false);
    expect(previewHtml(test)).toContain('New title');
    type(byId<HTMLInputElement>(test, 'cxw-welcome'), '   ');
    expect(text(byId(test, 'cxw-welcome-error'))).toContain('Welcome message is required.');
    expect(byId(test, 'cxw-welcome').getAttribute('aria-invalid')).toBe('true');
    expect(byId<HTMLButtonElement>(test, 'cxw-save').disabled).toBe(true);
    expect(text(test.root.querySelector('.cxw-hint'))).toBe('Fill in every wording field to save.');
    type(byId<HTMLInputElement>(test, 'cxw-welcome'), 'Hello');
    expect(text(byId(test, 'cxw-welcome-error'))).toBe('');
    expect(byId<HTMLButtonElement>(test, 'cxw-save').disabled).toBe(false);
    expect(text(test.root.querySelector('.cxw-hint'))).toBe('');
  });

  it('lists the default tags with an accessible remove button each', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    const list = byId(test, 'cxw-tag-list');
    expect(list.getAttribute('aria-label')).toBe('feedback tags');
    expect(Array.from(list.querySelectorAll('li')).map((node) => text(node.querySelector('.cxw-tag-text')))).toEqual(['bug', 'confusing', 'idea']);
    expect(list.querySelector('button[aria-label="remove tag bug"]')).not.toBeNull();
    expect(byId<HTMLInputElement>(test, 'cxw-tag-label').maxLength).toBe(20);
  });

  it('adds a tag, updates the preview and sends the tags on save', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    const label = byId<HTMLInputElement>(test, 'cxw-tag-label');
    const add = byId<HTMLButtonElement>(test, 'cxw-tag-add');
    expect(add.disabled).toBe(true);
    type(label, 'Big Idea');
    expect(add.disabled).toBe(false);
    add.click();
    expect(label.value).toBe('');
    expect(add.disabled).toBe(true);
    expect(Array.from(byId(test, 'cxw-tag-list').querySelectorAll('.cxw-tag-text')).map((node) => text(node))).toContain('Big Idea');
    expect(previewHtml(test)).toContain('Big Idea');
    byId<HTMLButtonElement>(test, 'cxw-save').click();
    await settle();
    expect(patches(test)).toEqual([{ widgetTheme: { tags: [...defaultWidgetTheme.tags, { id: 'big-idea', label: 'Big Idea' }] } }]);
  });

  it('adds a tag with Enter in the label field', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    const label = byId<HTMLInputElement>(test, 'cxw-tag-label');
    type(label, 'ux');
    label.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(Array.from(byId(test, 'cxw-tag-list').querySelectorAll('.cxw-tag-text')).map((node) => text(node))).toContain('ux');
  });

  it('removes a tag', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    byId(test, 'cxw-tag-list').querySelector<HTMLButtonElement>('button[aria-label="remove tag confusing"]')!.click();
    expect(Array.from(byId(test, 'cxw-tag-list').querySelectorAll('.cxw-tag-text')).map((node) => text(node))).toEqual(['bug', 'idea']);
    byId<HTMLButtonElement>(test, 'cxw-save').click();
    await settle();
    expect(patches(test)[0].widgetTheme.tags).toEqual([{ id: 'bug', label: 'bug' }, { id: 'idea', label: 'idea' }]);
  });

  it('shows the three tag errors', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    const label = byId<HTMLInputElement>(test, 'cxw-tag-label');
    const error = (): string => text(byId(test, 'cxw-tag-label-error'));
    type(label, '!!!');
    expect(error()).toContain('Use letters, numbers, dashes, or underscores.');
    expect(byId<HTMLButtonElement>(test, 'cxw-tag-add').disabled).toBe(true);
    type(label, 'Bug');
    expect(error()).toContain('That tag already exists.');
    type(label, 'ok');
    expect(error()).toBe('');
    for (const name of ['one', 'two', 'three']) {
      type(label, name);
      byId<HTMLButtonElement>(test, 'cxw-tag-add').click();
    }
    type(label, 'seven');
    expect(error()).toContain('Up to 6 tags.');
    expect(byId<HTMLButtonElement>(test, 'cxw-tag-add').disabled).toBe(true);
    expect(byId(test, 'cxw-tag-list').querySelectorAll('li')).toHaveLength(6);
  });

  it('re-checks the typed tag label when a tag is removed', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    const label = byId<HTMLInputElement>(test, 'cxw-tag-label');
    type(label, 'Bug');
    expect(text(byId(test, 'cxw-tag-label-error'))).toContain('That tag already exists.');
    byId(test, 'cxw-tag-list').querySelector<HTMLButtonElement>('button[aria-label="remove tag bug"]')!.click();
    expect(text(byId(test, 'cxw-tag-label-error'))).toBe('');
    expect(byId<HTMLButtonElement>(test, 'cxw-tag-add').disabled).toBe(false);
  });
});

describe('capture', () => {
  it('shows the consent style segmented and the six guide sentences', async () => {
    const test = await mount(fixtureOf({ plan: 'free' }));
    const labels = Array.from(test.root.querySelectorAll('[role="group"][aria-label="consent style"] button')).map((node) => text(node));
    expect(labels).toEqual(['wizard', 'checkboxes', 'prompts']);
    const lines = Array.from(test.root.querySelectorAll('.cxw-guide-line')).map((node) => text(node));
    expect(lines).toHaveLength(6);
    expect(lines).toContain('A message-only path is always available.');
    expect(lines.join(' ')).toContain('Applies to standard tokens. Test-session tokens show their own full-screen consent card');
    expect(lines.join(' ')).not.toMatch(/passive|active tokens/i);
    expect(lines.join(' ')).toContain('Opening the widget never grants capture consent.');
  });

  it('saves the consent style as a free field on a free plan and jumps the preview to consent', async () => {
    const test = await mount(fixtureOf({ plan: 'free' }));
    segment(test, 'preview stage', 'welcome').click();
    segment(test, 'consent style', 'checkboxes').click();
    expect(segment(test, 'preview stage', 'consent').getAttribute('aria-pressed')).toBe('true');
    byId<HTMLButtonElement>(test, 'cxw-save').click();
    await settle();
    expect(patches(test)).toEqual([{ widgetTheme: { consentStyle: 'checkboxes' } }]);
  });
});

describe('the preview pane', () => {
  it('has size and stage controls, a caption, the note and the id the gallery helpers use', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    expect(text(test.root.querySelector('.cxw-note'))).toBe('Try it here. This preview never captures or sends data.');
    expect(Array.from(test.root.querySelectorAll('[aria-label="preview size"] button')).map((node) => text(node))).toEqual(['desktop', 'mobile']);
    expect(Array.from(test.root.querySelectorAll('[aria-label="preview stage"] button')).map((node) => text(node))).toEqual(['welcome', 'consent', 'compose', 'success']);
    expect(text(test.root.querySelector('.cxw-caption'))).toBe('Testo launcher · bottom right · dark surface');
    segment(test, 'preview size', 'mobile').click();
    expect(byId(test, 'widget-preview').dataset.device).toBe('mobile');
    expect(segment(test, 'preview size', 'mobile').getAttribute('aria-pressed')).toBe('true');
  });

  it('collapses on a narrow window through its toggle', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    const toggle = test.root.querySelector<HTMLButtonElement>('.cxw-preview-toggle')!;
    const body = byId(test, 'cxw-preview-body');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    toggle.click();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(body.hidden).toBe(true);
    toggle.click();
    expect(body.hidden).toBe(false);
  });
});

describe('Pro marking (QA-19)', () => {
  it('marks accent, branding, wording and tags with [pro] on Free and links an owner to plans', async () => {
    const test = await mount(fixtureOf({ plan: 'free' }));
    expect(proTags(test)).toEqual(['[pro]', '[pro]', '[pro]', '[pro]']);
    const labels = Array.from(test.root.querySelectorAll('.cxw-label')).filter((node) => node.querySelector('.tag')).map((node) => text(node.querySelector('.cxw-label-text')));
    expect(labels).toEqual(['accent color', 'branding', 'wording', 'feedback tags']);
    const link = test.root.querySelector<HTMLAnchorElement>('.cxw-pro-note a')!;
    expect(text(link)).toBe('see plans ↗');
    const target = new URL(link.href, 'https://example.test');
    expect(target.searchParams.get('view')).toBe('settings');
    expect(target.searchParams.get('section')).toBe('billing');
    expect(test.root.querySelector('.cxw-pro-member')).toBeNull();
  });

  it('tells a Free member to ask the owner and offers no plans link', async () => {
    const test = await mount(fixtureOf({ plan: 'free', role: 'member' }));
    expect(proTags(test)).toContain('[pro]');
    expect(text(test.root.querySelector('.cxw-pro-member'))).toBe('Ask the workspace owner to upgrade.');
    expect(test.root.querySelector('a[href*="billing"]')).toBeNull();
    swatch(test).click();
    expect(test.root.getElementById('cxw-plans')).toBeNull();
    expect(byId(test, 'cxw-save-basics').className).toContain('ui-btn-primary');
  });

  it.each<Plan>(['pro', 'enterprise'])('shows no [pro] tags or plans link on %s', async (plan) => {
    const test = await mount(fixtureOf({ plan }));
    expect(test.root.querySelector('.tag')).toBeNull();
    expect(test.root.querySelector('.cxw-pro-note')).toBeNull();
    expect(test.root.querySelector('a[href*="billing"]')).toBeNull();
  });

  it('shows no [pro] tags for a beta workspace', async () => {
    const fixture = fixtureOf({ plan: 'pro' });
    fixture.access = { ...fixture.access, access: { effectivePlan: 'pro', kind: 'beta' } };
    const test = await mount(fixture);
    expect(test.root.querySelector('.tag')).toBeNull();
  });
});

describe('actions and saving', () => {
  it('has one primary, and save is off with nothing changed', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    const primaries = Array.from(test.root.querySelectorAll<HTMLElement>('.cxw-actions .ui-btn-primary')).filter((node) => !node.hidden);
    expect(primaries).toHaveLength(1);
    expect(text(primaries[0])).toBe('save');
    expect(byId<HTMLButtonElement>(test, 'cxw-save').disabled).toBe(true);
    expect(byId<HTMLButtonElement>(test, 'cxw-discard').hidden).toBe(true);
    expect(text(byId(test, 'cxw-reset'))).toBe('reset to defaults');
    expect(text(test.root.querySelector('.cxw-draft'))).toBe('');
  });

  it('saves the full diff on a paid plan, shows ✓ saved for two seconds and takes the server theme', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    vi.useFakeTimers();
    swatch(test).click();
    segment(test, 'surface', 'light').click();
    expect(text(test.root.querySelector('.cxw-draft'))).toBe('unsaved changes');
    byId<HTMLButtonElement>(test, 'cxw-save').click();
    await settleFake();
    expect(patches(test)).toEqual([{ widgetTheme: { accentColor: '#22d3ee', surface: 'light' } }]);
    expect(text(test.root.querySelector('.cxk-status'))).toBe('✓ saved');
    expect(test.root.querySelector<HTMLElement>('#cxw-editor')!.dataset.dirty).toBe('false');
    expect(byId<HTMLButtonElement>(test, 'cxw-save').disabled).toBe(true);
    expect(text(test.root.querySelector('.cxw-draft'))).toBe('');
    await vi.advanceTimersByTimeAsync(1900);
    expect(text(test.root.querySelector('.cxk-status'))).toBe('✓ saved');
    await vi.advanceTimersByTimeAsync(200);
    expect(text(test.root.querySelector('.cxk-status'))).toBe('');
  });

  it('sends branding with the theme on a paid plan only when it changed', async () => {
    const test = await mount(fixtureOf({ plan: 'pro', showBranding: true }));
    const toggle = byId<HTMLInputElement>(test, 'cxw-branding');
    toggle.checked = false;
    toggle.dispatchEvent(new Event('change'));
    byId<HTMLButtonElement>(test, 'cxw-save').click();
    await settle();
    expect(patches(test)).toEqual([{ widgetTheme: {}, showBranding: false }]);
    expect(byId<HTMLInputElement>(test, 'cxw-branding').checked).toBe(false);
    swatch(test).click();
    byId<HTMLButtonElement>(test, 'cxw-save').click();
    await settle();
    expect(patches(test)[1]).toEqual({ widgetTheme: { accentColor: '#22d3ee' } });
  });

  it('keeps the branding draft and the discard button when the save fails', async () => {
    const fixture = fixtureOf({ plan: 'pro', showBranding: true });
    fixture.route = ({ method }) => (method === 'PATCH' ? { status: 404, data: { error: 'not found' } } : undefined);
    const test = await mount(fixture);
    const toggle = byId<HTMLInputElement>(test, 'cxw-branding');
    toggle.checked = false;
    toggle.dispatchEvent(new Event('change'));
    byId<HTMLButtonElement>(test, 'cxw-save').click();
    await settle();
    expect(text(test.root.querySelector('.cxk-status'))).toBe('✗ Not found.');
    expect(toggle.disabled).toBe(false);
    expect(byId<HTMLButtonElement>(test, 'cxw-save').disabled).toBe(false);
    byId<HTMLButtonElement>(test, 'cxw-discard').click();
    expect(byId<HTMLInputElement>(test, 'cxw-branding').checked).toBe(true);
  });

  it('shows the Pro message for a 403 upgrade_required', async () => {
    const fixture = fixtureOf({ plan: 'pro' });
    fixture.route = ({ method }) => (method === 'PATCH' ? { status: 403, data: { error: 'Full widget customization requires Pro', code: 'upgrade_required' } } : undefined);
    const test = await mount(fixture);
    swatch(test).click();
    byId<HTMLButtonElement>(test, 'cxw-save').click();
    await settle();
    const line = test.root.querySelector('.cxk-status')!;
    expect(text(line)).toBe('✗ Full widget customisation needs Pro. See plans ↗.');
    expect(line.getAttribute('role')).toBe('alert');
  });

  it('shows the neutral owner-only message when a save is refused for the role', async () => {
    const fixture = fixtureOf({ plan: 'pro' });
    fixture.route = ({ method }) => (method === 'PATCH' ? { status: 403, data: { error: 'owner role required' } } : undefined);
    const test = await mount(fixture);
    swatch(test).click();
    byId<HTMLButtonElement>(test, 'cxw-save').click();
    await settle();
    expect(text(test.root.querySelector('.cxk-status'))).toBe('✗ Only the workspace owner can change this.');
  });

  it('never shows raw validator text from the server', async () => {
    const fixture = fixtureOf({ plan: 'pro' });
    fixture.route = ({ method }) => (method === 'PATCH' ? { status: 400, data: { error: '[body.widgetTheme] accentColor must be a 6-digit hex color' } } : undefined);
    const test = await mount(fixture);
    swatch(test).click();
    byId<HTMLButtonElement>(test, 'cxw-save').click();
    await settle();
    expect(text(test.root.querySelector('.cxk-status'))).not.toContain('[body');
  });

  it('disables the controls while saving and restores them after', async () => {
    const fixture = fixtureOf({ plan: 'pro' });
    fixture.hold = ['/api/projects/p1'];
    const test = await mount(fixture);
    swatch(test).click();
    byId<HTMLButtonElement>(test, 'cxw-save').click();
    await settle();
    expect(swatch(test).disabled).toBe(true);
    expect(byId<HTMLButtonElement>(test, 'cxw-save').disabled).toBe(true);
    expect(text(test.root.querySelector('.cxk-status'))).toBe('Saving…');
    byId<HTMLButtonElement>(test, 'cxw-save').click();
    expect(fixture.held).toHaveLength(1);
    fixture.held[0].release();
    await settle();
    expect(swatch(test).disabled).toBe(false);
    expect(patches(test)).toHaveLength(1);
  });

  it('keeps focus in the editor after a save leaves the save button off', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    swatch(test).click();
    const save = byId<HTMLButtonElement>(test, 'cxw-save');
    save.focus();
    expect(test.root.activeElement).toBe(save);
    save.click();
    await settle();
    expect(save.disabled).toBe(true);
    expect(test.root.activeElement).toBe(tabButton(test, 'launcher'));
  });

  it('keeps focus in the editor after discard changes hides the button', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    swatch(test).click();
    const discard = byId<HTMLButtonElement>(test, 'cxw-discard');
    discard.focus();
    expect(test.root.activeElement).toBe(discard);
    discard.click();
    expect(discard.hidden).toBe(true);
    expect(test.root.activeElement).toBe(tabButton(test, 'launcher'));
  });

  it('keeps a half-typed tag label and an invalid hex entry when a save fails', async () => {
    const fixture = fixtureOf({ plan: 'pro' });
    fixture.route = ({ method }) => (method === 'PATCH' ? { status: 404, data: { error: 'not found' } } : undefined);
    const test = await mount(fixture);
    swatch(test).click();
    type(byId<HTMLInputElement>(test, 'cxw-tag-label'), 'half');
    type(byId<HTMLInputElement>(test, 'cxw-hex'), 'zz');
    byId<HTMLButtonElement>(test, 'cxw-save').click();
    await settle();
    expect(byId<HTMLInputElement>(test, 'cxw-tag-label').value).toBe('half');
    expect(byId<HTMLInputElement>(test, 'cxw-hex').value).toBe('zz');
    expect(text(byId(test, 'cxw-hex-error'))).not.toBe('');
  });

  it('puts the page header in the controls column and the preview beside it', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    const main = test.root.querySelector('.cxw-main')!;
    expect(main.querySelector('.ui-page-header')).not.toBeNull();
    expect(main.querySelector('#cxw-editor')).not.toBeNull();
    expect(test.root.querySelector('.cxw-aside')!.tagName).toBe('DIV');
    expect(test.root.querySelectorAll('.ui-page-header')).toHaveLength(1);
  });

  it('drops a response that arrives after the screen was left', async () => {
    const fixture = fixtureOf({ plan: 'pro' });
    fixture.hold = ['/api/projects/p1'];
    const test = await mount(fixture);
    swatch(test).click();
    byId<HTMLButtonElement>(test, 'cxw-save').click();
    await settle();
    const status = test.root.querySelector('.cxk-status')!;
    await test.destroy();
    fixture.held[0].release();
    await settle();
    expect(text(status)).not.toContain('saved');
    expect(test.calls.authErrors).toBe(0);
  });

  it('on Free with a Pro change offers see plans and save basics, and sends only the free fields', async () => {
    const test = await mount(fixtureOf({ plan: 'free' }));
    swatch(test).click();
    expect(byId<HTMLButtonElement>(test, 'cxw-save').hidden).toBe(true);
    const plans = byId<HTMLAnchorElement>(test, 'cxw-plans');
    expect(plans.hidden).toBe(false);
    expect(text(plans)).toBe('see plans ↗');
    expect(new URL(plans.href, 'https://example.test').searchParams.get('section')).toBe('billing');
    expect(byId<HTMLButtonElement>(test, 'cxw-save-basics').disabled).toBe(true);
    expect(text(test.root.querySelector('.cxw-hint'))).toBe("Pro changes stay a preview and aren't applied to your site.");
    expect(text(test.root.querySelector('.cxw-draft'))).toBe('unsaved changes · includes Pro preview');
    segment(test, 'position', 'left').click();
    expect(byId<HTMLButtonElement>(test, 'cxw-save-basics').disabled).toBe(false);
    byId<HTMLButtonElement>(test, 'cxw-save-basics').click();
    await settle();
    expect(patches(test)).toEqual([{ widgetTheme: { position: 'bottom-left' } }]);
    expect(swatch(test).getAttribute('aria-pressed')).toBe('true');
    expect(byId<HTMLInputElement>(test, 'cxw-hex').value).toBe('#22d3ee');
    expect(test.root.querySelector<HTMLElement>('#cxw-editor')!.dataset.dirty).toBe('true');
    expect(byId<HTMLButtonElement>(test, 'cxw-save-basics').disabled).toBe(true);
  });

  it('treats branding removal as a Pro preview on Free and keeps the toggle on', async () => {
    const test = await mount(fixtureOf({ plan: 'free', showBranding: false }));
    const toggle = byId<HTMLInputElement>(test, 'cxw-branding');
    expect(toggle.checked).toBe(true);
    toggle.checked = false;
    toggle.dispatchEvent(new Event('change'));
    expect(byId<HTMLAnchorElement>(test, 'cxw-plans').hidden).toBe(false);
    expect(byId<HTMLButtonElement>(test, 'cxw-save-basics').disabled).toBe(true);
    expect(text(test.root.querySelector('.cxw-draft'))).toContain('includes Pro preview');
    expect(patches(test)).toEqual([]);
  });

  it('on Free with only a free change shows save, sends the free fields and never branding', async () => {
    const test = await mount(fixtureOf({ plan: 'free' }));
    expect(byId<HTMLButtonElement>(test, 'cxw-save').disabled).toBe(true);
    segment(test, 'position', 'left').click();
    expect(byId<HTMLButtonElement>(test, 'cxw-save').hidden).toBe(false);
    expect(byId<HTMLButtonElement>(test, 'cxw-save').disabled).toBe(false);
    byId<HTMLButtonElement>(test, 'cxw-save').click();
    await settle();
    expect(patches(test)).toEqual([{ widgetTheme: { position: 'bottom-left' } }]);
  });

  it('on Free an empty wording field is a preview that never blocks the basics', async () => {
    const test = await mount(fixtureOf({ plan: 'free' }));
    type(byId<HTMLInputElement>(test, 'cxw-title'), '');
    segment(test, 'position', 'left').click();
    expect(text(test.root.querySelector('.cxw-hint'))).toBe("Pro changes stay a preview and aren't applied to your site.");
    expect(byId<HTMLButtonElement>(test, 'cxw-save-basics').disabled).toBe(false);
    byId<HTMLButtonElement>(test, 'cxw-save-basics').click();
    await settle();
    expect(patches(test)).toEqual([{ widgetTheme: { position: 'bottom-left' } }]);
  });

  it('lets a member save the theme and never sends branding', async () => {
    const test = await mount(fixtureOf({ plan: 'pro', role: 'member', showBranding: true }));
    swatch(test).click();
    byId<HTMLButtonElement>(test, 'cxw-save').click();
    await settle();
    expect(patches(test)).toEqual([{ widgetTheme: { accentColor: '#22d3ee' } }]);
    expect(text(test.root.querySelector('.cxk-status'))).toBe('✓ saved');
  });

  it('keeps the owner branding choice when a member resets to defaults', async () => {
    const test = await mount(fixtureOf({ plan: 'pro', role: 'member', showBranding: false, stored: theme({ accentColor: '#22d3ee' }) }));
    byId<HTMLButtonElement>(test, 'cxw-reset').click();
    byId<HTMLButtonElement>(test, 'cxw-save').click();
    await settle();
    expect(patches(test)).toHaveLength(1);
    expect(patches(test)[0]).not.toHaveProperty('showBranding');
  });
});

describe('discard and reset', () => {
  it('discards back to the saved configuration and reports it', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    swatch(test).click();
    type(byId<HTMLInputElement>(test, 'cxw-title'), 'Changed');
    byId<HTMLButtonElement>(test, 'cxw-discard').click();
    expect(swatch(test, '#4ade80').getAttribute('aria-pressed')).toBe('true');
    expect(byId<HTMLInputElement>(test, 'cxw-title').value).toBe(defaultWidgetTheme.title);
    expect(byId<HTMLInputElement>(test, 'cxw-hex').value).toBe('#4ade80');
    expect(test.root.querySelector<HTMLElement>('#cxw-editor')!.dataset.dirty).toBe('false');
    expect(text(test.root.querySelector('.cxk-status'))).toBe('Draft discarded. Your saved configuration is restored.');
  });

  it('resets to the defaults without saving, owners reset branding to shown', async () => {
    const test = await mount(fixtureOf({ plan: 'pro', showBranding: false, stored: theme({ accentColor: '#22d3ee', surface: 'light' }) }));
    expect(byId<HTMLInputElement>(test, 'cxw-branding').checked).toBe(false);
    byId<HTMLButtonElement>(test, 'cxw-reset').click();
    expect(swatch(test, '#4ade80').getAttribute('aria-pressed')).toBe('true');
    expect(segment(test, 'surface', 'dark').getAttribute('aria-pressed')).toBe('true');
    expect(byId<HTMLInputElement>(test, 'cxw-branding').checked).toBe(true);
    expect(text(test.root.querySelector('.cxk-status'))).toBe('Defaults are ready to preview. Save to apply them.');
    expect(patches(test)).toEqual([]);
    expect(byId<HTMLButtonElement>(test, 'cxw-save').disabled).toBe(false);
    byId<HTMLButtonElement>(test, 'cxw-save').click();
    await settle();
    expect(patches(test)).toEqual([{ widgetTheme: { accentColor: '#4ade80', surface: 'dark' }, showBranding: true }]);
  });
});

describe('leave guard', () => {
  function dialog(test: ScreenTest): HTMLElement | null {
    return test.root.querySelector<HTMLElement>('[role="dialog"][aria-modal="true"]');
  }

  function leave(state: typeof import('./state'), calls: { proceeded: number }): void {
    state.guardNavigation(() => {
      calls.proceeded += 1;
    });
  }

  it('asks to stay or discard while dirty, and proceeds on discard', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    const state = await import('./state');
    const calls = { proceeded: 0 };
    swatch(test).click();
    leave(state, calls);
    expect(calls.proceeded).toBe(0);
    expect(text(dialog(test))).toContain('Leave without saving?');
    expect(test.root.querySelector('#settings-discard-dialog')).toBeNull();
    const buttons = Array.from(dialog(test)!.querySelectorAll<HTMLButtonElement>('button'));
    expect(buttons.map((node) => text(node)).some((label) => label.startsWith('stay'))).toBe(true);
    expect(buttons.map((node) => text(node))).toContain('discard changes');
    expect(buttons.map((node) => text(node)).join(' ')).not.toMatch(/save and leave/i);
    buttons.find((node) => text(node).startsWith('stay'))!.click();
    await settle();
    expect(calls.proceeded).toBe(0);
    leave(state, calls);
    Array.from(dialog(test)!.querySelectorAll<HTMLButtonElement>('button')).find((node) => text(node) === 'discard changes')!.click();
    await settle();
    expect(calls.proceeded).toBe(1);
  });

  it('proceeds at once with no change', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    const state = await import('./state');
    const calls = { proceeded: 0 };
    leave(state, calls);
    expect(calls.proceeded).toBe(1);
    expect(dialog(test)).toBeNull();
  });

  it('leaves without asking once the draft is saved', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    const state = await import('./state');
    const calls = { proceeded: 0 };
    swatch(test).click();
    byId<HTMLButtonElement>(test, 'cxw-save').click();
    await settle();
    leave(state, calls);
    expect(calls.proceeded).toBe(1);
  });

  it('proceeds at once after discarding the draft', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    const state = await import('./state');
    const calls = { proceeded: 0 };
    swatch(test).click();
    byId<HTMLButtonElement>(test, 'cxw-discard').click();
    leave(state, calls);
    expect(calls.proceeded).toBe(1);
  });

  it('clears the guard when the screen is destroyed', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    const state = await import('./state');
    const calls = { proceeded: 0 };
    swatch(test).click();
    await test.destroy();
    leave(state, calls);
    expect(calls.proceeded).toBe(1);
  });
});

describe('reporters can hear back', () => {
  const sent = (fixture: Fixture): unknown[] => fixture.requests.filter((request) => request.url === '/api/projects/p1/reporter-contact' && request.method === 'PUT').map((request) => request.body);
  const card = (test: ScreenTest): HTMLElement => byId(test, 'cxw-reporter-contact');
  const urlInput = (test: ScreenTest): HTMLInputElement => byId<HTMLInputElement>(test, 'cxw-reporter-privacy');
  const saveButton = (test: ScreenTest): HTMLButtonElement => Array.from(card(test).querySelectorAll<HTMLButtonElement>('button')).find((item) => text(item) === 'save')!;
  function setUrl(test: ScreenTest, value: string): void {
    urlInput(test).value = value;
    urlInput(test).dispatchEvent(new Event('input', { bubbles: true }));
  }

  it('shows the section for an owner with the helper text and the fixed-email toggle off while the main toggle is off', async () => {
    const test = await mount(fixtureOf({ plan: 'pro' }));
    expect(text(card(test).querySelector('h2'))).toBe('Reporters can hear back');
    expect(text(card(test))).toContain('Reporters see this link next to the email field. You decide how their address is used; say so in your privacy policy. Testosaurus sends the emails for you and erases the address 30 days after the fixed email, or sooner if they stop emails.');
    expect(byId<HTMLInputElement>(test, 'cxw-reporter-enabled').checked).toBe(false);
    expect(byId<HTMLInputElement>(test, 'cxw-reporter-fixed').disabled).toBe(true);
    byId<HTMLInputElement>(test, 'cxw-reporter-enabled').click();
    expect(byId<HTMLInputElement>(test, 'cxw-reporter-fixed').disabled).toBe(false);
    expect(byId<HTMLInputElement>(test, 'cxw-reporter-fixed').checked).toBe(true);
  });

  it('refuses to turn the toggle on without an address and sends nothing', async () => {
    const fixture = fixtureOf({ plan: 'pro' });
    const test = await mount(fixture);
    byId<HTMLInputElement>(test, 'cxw-reporter-enabled').click();
    saveButton(test).click();
    await settle();
    expect(sent(fixture)).toEqual([]);
    expect(text(card(test))).toContain('Enter your privacy policy address to turn this on.');
  });

  it('saves the toggles and the address with a PUT and marks the card clean', async () => {
    const fixture = fixtureOf({ plan: 'pro' });
    const base = fixture.route;
    fixture.route = (request) => (request.method === 'PUT' && request.url.pathname === '/api/projects/p1/reporter-contact' ? { status: 200, data: request.body } : base?.(request));
    const test = await mount(fixture);
    byId<HTMLInputElement>(test, 'cxw-reporter-enabled').click();
    setUrl(test, 'https://example.com/privacy');
    expect(card(test).getAttribute('data-dirty')).toBe('true');
    saveButton(test).click();
    await settle();
    expect(sent(fixture)).toEqual([{ enabled: true, privacyUrl: 'https://example.com/privacy', fixedNotice: true }]);
    expect(card(test).getAttribute('data-dirty')).toBe('false');
  });

  it('shows the 422 message from the server next to the field', async () => {
    const fixture = fixtureOf({ plan: 'pro' });
    const base = fixture.route;
    fixture.route = (request) =>
      request.method === 'PUT' && request.url.pathname === '/api/projects/p1/reporter-contact' ? { status: 422, data: { error: 'That address is not a public web page.' } } : base?.(request);
    const test = await mount(fixture);
    byId<HTMLInputElement>(test, 'cxw-reporter-enabled').click();
    setUrl(test, 'https://example.com/privacy');
    saveButton(test).click();
    await settle();
    expect(text(card(test))).toContain('That address is not a public web page.');
    expect(card(test).getAttribute('data-dirty')).toBe('true');
  });

  it('reads the saved values and shows them read-only to a member', async () => {
    const fixture = fixtureOf({ plan: 'pro', role: 'member' });
    fixture.projects = [{ ...fixture.projects[0], reporter_contact_enabled: 1, reporter_privacy_url: 'https://example.com/privacy', reporter_fixed_notice: 0 }];
    const test = await mount(fixture);
    expect(byId<HTMLInputElement>(test, 'cxw-reporter-enabled').checked).toBe(true);
    expect(byId<HTMLInputElement>(test, 'cxw-reporter-enabled').disabled).toBe(true);
    expect(byId<HTMLInputElement>(test, 'cxw-reporter-fixed').checked).toBe(false);
    expect(urlInput(test).value).toBe('https://example.com/privacy');
    expect(urlInput(test).readOnly).toBe(true);
    expect(Array.from(card(test).querySelectorAll('button'))).toEqual([]);
  });
});
