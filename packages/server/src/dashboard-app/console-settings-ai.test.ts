// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { createFixture, PROJECT, settle } from './console-test-kit';
import type { Fixture } from './console-test-kit';
import { mountScreenForTest } from './console-screen-test-kit';
import type { ScreenTest, ScreenTestOptions } from './console-screen-test-kit';

const SEARCH = '?ui=console&view=settings&section=ai&project=p1';

const MODELS = [
  { id: 'acme/big', label: 'Big Model', owner: 'acme', inMicrosPerTok: 9000, outMicrosPerTok: 36000, vision: false, structuredOutput: true, free: false },
  { id: 'acme/tiny-vision', label: 'Tiny Vision', owner: 'acme', inMicrosPerTok: 100, outMicrosPerTok: 400, vision: true, structuredOutput: true, free: false },
  { id: 'zenith/cheap-vision', label: 'Cheap Vision', owner: 'zenith', inMicrosPerTok: 50, outMicrosPerTok: 200, vision: true, structuredOutput: false, free: false },
  { id: 'zenith/deep', label: 'Deep One', owner: 'zenith', inMicrosPerTok: 500, outMicrosPerTok: 2000, vision: false, structuredOutput: true, free: false }
];

const FORBIDDEN = [/Server default/, /\bRoles\b/, /distillation/i, /distill/i, /\bproject\b/i, /submission/i];

let current: ScreenTest | null = null;

afterEach(async () => {
  await current?.destroy();
  current = null;
});

function fixtureOf(project: Record<string, unknown> = {}, usage?: Record<string, unknown>): Fixture {
  const fixture = createFixture({ projects: [{ ...PROJECT, ...project }] });
  fixture.responses['/api/models'] = { default: 'acme/big', models: MODELS };
  fixture.usage = { ...fixture.usage, plan: 'enterprise', ...usage };
  return fixture;
}

async function mount(fixture: Fixture, options: ScreenTestOptions = {}): Promise<ScreenTest> {
  current = await mountScreenForTest(async () => (await import('./console-settings-ai')).aiScreen, { search: SEARCH, fixture, ...options });
  return current;
}

function text(node: Element | null | undefined): string {
  return (node?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function pick(select: HTMLSelectElement, value: string): void {
  select.value = value;
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

function select(test: ScreenTest, id: string): HTMLSelectElement {
  return test.root.querySelector<HTMLSelectElement>(`#${id}`)!;
}

function save(test: ScreenTest): void {
  test.root.querySelector<HTMLFormElement>('form.ui-form')!.requestSubmit();
}

function patches(fixture: Fixture): Array<{ url: string; body: unknown }> {
  return fixture.requests.filter((request) => request.method === 'PATCH' && request.url === '/api/projects/p1');
}

const AI_USAGE = {
  resources: [{ id: 'ai', kind: 'metered', label: 'AI', unit: 'EUR', description: '', usage: 20000, usageLabel: '€0.02', included: 1000000, remaining: 980000, chargedMicros: 0, period: '2026-10', alertThresholdPct: 80, alertable: false, behavior: '', requiredPlan: null }]
};

describe('ai analysis page frame', () => {
  it('shows the page header with the app scope and no classic heading or tab row', async () => {
    const test = await mount(fixtureOf());
    const title = test.root.querySelector('h1.ui-page-title')!;
    expect(text(title)).toBe('›ai analysis');
    expect(text(test.root.querySelector('.ui-page-scope'))).toBe('this app · demo');
    expect(test.root.querySelector('.settings-tabs')).toBeNull();
    expect(test.root.querySelector('.cx-page')!.classList.contains('cxa-ai')).toBe(true);
  });

  it('is an app screen and loads the app, the catalogue and this month usage', async () => {
    const fixture = fixtureOf({}, AI_USAGE);
    const test = await mount(fixture);
    const paths = fixture.requests.map((request) => request.url);
    expect(paths).toContain('/api/projects');
    expect(paths).toContain('/api/models');
    expect(paths).toContain('/api/usage');
    expect(test.ctx.projectId).toBe('p1');
    const { aiScreen } = await import('./console-settings-ai');
    expect(aiScreen?.needsProject).toBe(true);
  });
});

describe('ai analysis page for the owner', () => {
  it('shows the analysis toggle with its hint and a muted line only when it is off', async () => {
    const test = await mount(fixtureOf());
    const toggle = test.root.querySelector<HTMLInputElement>('#cxa-ai-distill')!;
    expect(toggle.checked).toBe(true);
    expect(text(test.root.querySelector('label[for="cxa-ai-distill"]'))).toBe('Analyse new reports with AI');
    expect(text(test.root.querySelector('#cxa-ai-distill-hint'))).toBe('Testosaurus writes the AI summary, steps and suggested cause for each new report.');
    expect(test.root.querySelector('#cxa-ai-off-note')!.hasAttribute('hidden')).toBe(true);
    toggle.checked = false;
    toggle.dispatchEvent(new Event('change', { bubbles: true }));
    const note = test.root.querySelector('#cxa-ai-off-note')!;
    expect(note.hasAttribute('hidden')).toBe(false);
    expect(text(note)).toBe('New reports are kept as they arrive, without an AI summary.');
  });

  it('starts the app with analysis off when the app says so', async () => {
    const test = await mount(fixtureOf({ distill_enabled: false }));
    expect(test.root.querySelector<HTMLInputElement>('#cxa-ai-distill')!.checked).toBe(false);
    expect(test.root.querySelector('#cxa-ai-off-note')!.hasAttribute('hidden')).toBe(false);
  });

  it('lists the two task rows with Testosaurus default first and the current model line', async () => {
    const test = await mount(fixtureOf());
    expect(text(test.root.querySelector('#cxa-ai-models-card .cxk-card-heading'))).toBe('AI models by task');
    expect(text(test.root.querySelector('label[for="cxa-ai-default"]'))).toBe('Summarize reports');
    expect(text(test.root.querySelector('label[for="cxa-ai-vision"]'))).toBe('Read screenshots');
    const summarize = select(test, 'cxa-ai-default');
    const first = summarize.options[0];
    expect(first.value).toBe('');
    expect(first.textContent).toBe('Testosaurus default');
    expect(summarize.value).toBe('');
    expect(text(test.root.querySelector('#cxa-ai-default-current'))).toBe('currently Big Model');
    const vision = select(test, 'cxa-ai-vision');
    expect(vision.options[0].value).toBe('');
    expect(vision.options[0].textContent).toBe('Testosaurus default');
    expect(text(test.root.querySelector('#cxa-ai-vision-current'))).toBe('currently Big Model');
  });

  it('groups the other options by provider', async () => {
    const test = await mount(fixtureOf());
    const groups = Array.from(select(test, 'cxa-ai-default').querySelectorAll('optgroup')).map((group) => [group.label, Array.from(group.querySelectorAll('option')).map((option) => option.value)]);
    expect(groups).toEqual([
      ['acme', ['acme/big', 'acme/tiny-vision']],
      ['zenith', ['zenith/cheap-vision', 'zenith/deep']]
    ]);
  });

  it('does not call a saved vision model without image input missing from the catalogue', async () => {
    const settings = JSON.stringify({ vision: 'zenith/deep' });
    const test = await mount(fixtureOf({ ai_settings: settings }));
    const visionSelect = select(test, 'cxa-ai-vision');
    expect(visionSelect.value).toBe('zenith/deep');
    expect(text(visionSelect.selectedOptions[0])).toBe('Deep One');
  });

  it('flags a saved model the catalogue does not know', async () => {
    const settings = JSON.stringify({ default: 'ghost/model' });
    const test = await mount(fixtureOf({ ai_settings: settings }));
    expect(text(select(test, 'cxa-ai-default').selectedOptions[0])).toBe('a custom model (not in the catalog)');
  });

  it('survives a catalogue without a model list', async () => {
    const fixture = fixtureOf();
    fixture.responses['/api/models'] = { default: 'acme/big' };
    const test = await mount(fixture);
    expect(test.root.querySelector('#cxa-ai-default')).not.toBeNull();
    expect(test.root.querySelector('.load-error')).toBeNull();
  });

  it('lists only models with image input for reading screenshots', async () => {
    const test = await mount(fixtureOf());
    const values = Array.from(select(test, 'cxa-ai-vision').querySelectorAll('option')).map((option) => option.value);
    expect(values).toEqual(['', 'acme/tiny-vision', 'zenith/cheap-vision']);
  });

  it('shows the saved choices and hides the default line once a model is chosen', async () => {
    const settings = JSON.stringify({ default: 'zenith/deep', vision: 'acme/tiny-vision' });
    const test = await mount(fixtureOf({ ai_settings: settings }));
    expect(select(test, 'cxa-ai-default').value).toBe('zenith/deep');
    expect(select(test, 'cxa-ai-vision').value).toBe('acme/tiny-vision');
    expect(test.root.querySelector('#cxa-ai-default-current')!.hasAttribute('hidden')).toBe(true);
    pick(select(test, 'cxa-ai-default'), '');
    expect(test.root.querySelector('#cxa-ai-default-current')!.hasAttribute('hidden')).toBe(false);
  });

  it('writes the credit used in cents and below one cent as <€0.01', async () => {
    const tiny = { resources: [{ ...AI_USAGE.resources[0], usage: 2560, usageLabel: '€0.00256', included: 3000000 }] };
    const test = await mount(fixtureOf({}, tiny));
    expect(text(test.root.querySelector('#cxa-ai-usage'))).toBe('<€0.01 of €3.00 included AI analysis used this month · billing & usage');
  });

  it('writes the cost line from the chosen models and the usage line from this month', async () => {
    const test = await mount(fixtureOf({}, AI_USAGE));
    const { estimateReportMicros, worstCallMicros } = await import('./views-ai');
    const { meterEuroText } = await import('./console-billing-parts');
    const big = MODELS[0];
    const typical = meterEuroText(estimateReportMicros(big));
    const worst = meterEuroText(worstCallMicros(big));
    expect(text(test.root.querySelector('#cxa-ai-cost'))).toBe(`About ${typical} per report with these models · at most ${worst} for a very long report.`);
    expect(text(test.root.querySelector('#cxa-ai-usage'))).toBe('€0.02 of €1.00 included AI analysis used this month · billing & usage');
    const link = test.root.querySelector<HTMLAnchorElement>('#cxa-ai-usage a')!;
    expect(link.textContent).toBe('billing & usage');
    expect(new URL(link.href).searchParams.get('section')).toBe('billing');
    expect(link.hasAttribute('data-cx-nav')).toBe(true);
    pick(select(test, 'cxa-ai-default'), 'zenith/deep');
    expect(text(test.root.querySelector('#cxa-ai-cost'))).toContain(meterEuroText(estimateReportMicros(MODELS[3])));
  });

  it('leaves the usage line out when the usage document has no AI row', async () => {
    const test = await mount(fixtureOf());
    expect(test.root.querySelector('#cxa-ai-usage')).toBeNull();
  });

  it('keeps both advanced sections collapsed with the exact fixes intro', async () => {
    const test = await mount(fixtureOf());
    const details = Array.from(test.root.querySelectorAll<HTMLDetailsElement>('details.cxk-disclosure'));
    expect(details).toHaveLength(2);
    expect(details.map((item) => item.open)).toEqual([false, false]);
    expect(details.map((item) => text(item.querySelector('summary')))).toEqual(['▸custom categories[advanced]', '▸testosaurus-run fixes[advanced]']);
    expect(text(test.root.querySelector('#cxa-ai-fixes-intro'))).toBe("Only needed if you want Testosaurus to open fixes through GitHub Actions. Your own coding agent over MCP doesn't need this.");
    expect(test.root.querySelector('.cxa-ai-fixes #coding-workflow-preview')).not.toBeNull();
  });

  it('shows saved category roles, their routing and the add, auto-assign and remove controls', async () => {
    const settings = JSON.stringify({ roles: [{ slug: 'deep', label: 'Deep dive', model: 'zenith/deep', instructions: 'Look at the code' }], categories: { bug: 'deep' } });
    const test = await mount(fixtureOf({ ai_settings: settings }));
    const name = test.root.querySelector<HTMLInputElement>('.cxa-ai-category-role input[type="text"]')!;
    expect(name.value).toBe('Deep dive');
    expect(test.root.querySelector<HTMLTextAreaElement>('.cxa-ai-category-role textarea')!.value).toBe('Look at the code');
    expect(select(test, 'cxa-ai-route-bug').value).toBe('deep');
    expect(select(test, 'cxa-ai-route-idea').value).toBe('');
    expect(text(select(test, 'cxa-ai-route-idea').options[0])).toBe('none');
    expect(test.root.querySelector('#cxa-ai-add-category-role')).not.toBeNull();
    expect(test.root.querySelector('#cxa-ai-auto-assign')).not.toBeNull();
    expect(test.root.querySelector('.cxa-ai-category-role button.cxa-ai-remove')).not.toBeNull();
  });
});

describe('saving', () => {
  it('sends the payload the classic page builds for the same choices', async () => {
    const fixture = fixtureOf({}, AI_USAGE);
    const test = await mount(fixture);
    const { buildAiSettingsPayload } = await import('./views-ai');
    pick(select(test, 'cxa-ai-default'), 'zenith/deep');
    pick(select(test, 'cxa-ai-vision'), 'acme/tiny-vision');
    save(test);
    await settle();
    const expected = buildAiSettingsPayload({ defaultModel: 'zenith/deep', visionModel: 'acme/tiny-vision', roles: [], categories: { bug: '', confusing: '', idea: '', other: '' } });
    expect(patches(fixture).map((request) => request.body)).toEqual([{ aiSettings: expected, distillEnabled: true }]);
    expect(text(test.root.querySelector('.form-status'))).toBe('✓ saved');
  });

  it('sends the analysis switch with the models', async () => {
    const fixture = fixtureOf();
    const test = await mount(fixture);
    const toggle = test.root.querySelector<HTMLInputElement>('#cxa-ai-distill')!;
    toggle.checked = false;
    toggle.dispatchEvent(new Event('change', { bubbles: true }));
    save(test);
    await settle();
    expect(patches(fixture)[0].body).toMatchObject({ distillEnabled: false });
  });

  it('adds a category role, routes a category to it and saves roles and categories the classic way', async () => {
    const fixture = fixtureOf();
    const test = await mount(fixture);
    const { buildAiSettingsPayload } = await import('./views-ai');
    const nameInput = test.root.querySelector<HTMLInputElement>('#cxa-ai-new-category-role')!;
    nameInput.value = 'Deep dive';
    test.root.querySelector<HTMLButtonElement>('#cxa-ai-add-category-role')!.click();
    const roleSelect = test.root.querySelector<HTMLSelectElement>('.cxa-ai-category-role select')!;
    pick(roleSelect, 'zenith/deep');
    pick(select(test, 'cxa-ai-route-bug'), 'deep-dive');
    save(test);
    await settle();
    const expected = buildAiSettingsPayload({ defaultModel: '', visionModel: '', roles: [{ slug: 'deep-dive', label: 'Deep dive', model: 'zenith/deep' }], categories: { bug: 'deep-dive', confusing: '', idea: '', other: '' } });
    expect(patches(fixture)[0].body).toEqual({ aiSettings: expected, distillEnabled: true });
  });

  it('removes a category role and clears the routing that pointed at it', async () => {
    const settings = JSON.stringify({ roles: [{ slug: 'deep', label: 'Deep dive', model: 'zenith/deep' }], categories: { bug: 'deep' } });
    const fixture = fixtureOf({ ai_settings: settings });
    const test = await mount(fixture);
    test.root.querySelector<HTMLButtonElement>('.cxa-ai-category-role button.cxa-ai-remove')!.click();
    expect(test.root.querySelector('.cxa-ai-category-role')).toBeNull();
    expect(select(test, 'cxa-ai-route-bug').value).toBe('');
    save(test);
    await settle();
    expect(patches(fixture)[0].body).toEqual({ aiSettings: { default: null, vision: null, roles: [] }, distillEnabled: true });
  });

  it('moves focus to the add field after removing a category role', async () => {
    const settings = JSON.stringify({ roles: [{ slug: 'deep', label: 'Deep dive', model: 'zenith/deep' }] });
    const test = await mount(fixtureOf({ ai_settings: settings }));
    expect(test.root.isConnected).toBe(true);
    test.root.querySelector<HTMLButtonElement>('.cxa-ai-category-role button.cxa-ai-remove')!.click();
    expect((test.root.getRootNode() as ShadowRoot).activeElement).toBe(test.root.querySelector('#cxa-ai-new-category-role'));
  });

  it('auto-assigns the models and a category role like the classic page', async () => {
    const fixture = fixtureOf();
    const test = await mount(fixture);
    const { autoAssignDraft, buildAiSettingsPayload } = await import('./views-ai');
    test.root.querySelector<HTMLButtonElement>('#cxa-ai-auto-assign')!.click();
    const draft = { defaultModel: '', visionModel: '', roles: [] as Array<{ slug?: string; label: string; model: string }>, categories: { bug: '', confusing: '', idea: '', other: '' } };
    autoAssignDraft(draft, 'acme/big', MODELS);
    expect(select(test, 'cxa-ai-default').value).toBe(draft.defaultModel);
    save(test);
    await settle();
    expect(patches(fixture)[0].body).toEqual({ aiSettings: buildAiSettingsPayload(draft), distillEnabled: true });
  });

  it('saves a fix role through the same single save', async () => {
    const fixture = fixtureOf();
    const test = await mount(fixture);
    const nameInput = test.root.querySelector<HTMLInputElement>('#cxa-ai-new-fix-role')!;
    nameInput.value = 'Fixer';
    test.root.querySelector<HTMLButtonElement>('#cxa-ai-add-fix-role')!.click();
    pick(test.root.querySelector<HTMLSelectElement>('.cxa-ai-fix-role select')!, 'zenith/deep');
    const fill = (label: string, value: string): void => {
      const input = test.root.querySelector<HTMLInputElement | HTMLTextAreaElement>(`.cxa-ai-fixes [aria-label="${label}"]`)!;
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    fill('Role 1 base branch', 'main');
    fill('Role 1 allowed paths', 'src');
    fill('Role 1 test commands', 'npm test');
    save(test);
    await settle();
    const body = patches(fixture)[0].body as { aiSettings: { roles: Array<{ slug: string; kind: string; coding: { baseBranch: string; allowedPaths: string[]; testCommands: string[] } }> } };
    expect(body.aiSettings.roles).toHaveLength(1);
    expect(body.aiSettings.roles[0]).toMatchObject({ slug: 'fixer', kind: 'coding', coding: { baseBranch: 'main', allowedPaths: ['src'], testCommands: ['npm test'] } });
  });

  it('does not save when Enter is pressed in a fix setup field', async () => {
    const fixture = fixtureOf();
    const test = await mount(fixture);
    test.root.querySelector<HTMLInputElement>('#cxa-ai-new-fix-role')!.value = 'Fixer';
    test.root.querySelector<HTMLButtonElement>('#cxa-ai-add-fix-role')!.click();
    const field = test.root.querySelector<HTMLInputElement>('.cxa-ai-fixes [aria-label="Role 1 base branch"]')!;
    const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    field.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    await settle();
    expect(patches(fixture)).toHaveLength(0);
  });

  it('hands an expired session to the shell when the save is refused', async () => {
    const fixture = fixtureOf();
    fixture.route = ({ method }) => (method === 'PATCH' ? { status: 401, data: { error: 'unauthorized' } } : undefined);
    const test = await mount(fixture);
    pick(select(test, 'cxa-ai-default'), 'zenith/deep');
    save(test);
    await settle();
    expect(test.calls.authErrors).toBeGreaterThan(0);
  });

  it('shows an incomplete fix role in the form alert and sends nothing', async () => {
    const fixture = fixtureOf();
    const test = await mount(fixture);
    test.root.querySelector<HTMLInputElement>('#cxa-ai-new-fix-role')!.value = 'Fixer';
    test.root.querySelector<HTMLButtonElement>('#cxa-ai-add-fix-role')!.click();
    pick(test.root.querySelector<HTMLSelectElement>('.cxa-ai-fix-role select')!, 'zenith/deep');
    save(test);
    await settle();
    expect(patches(fixture)).toHaveLength(0);
    expect(text(test.root.querySelector('.form-alert'))).toContain('base branch');
  });

  it('sends once when the form is submitted twice', async () => {
    const fixture = fixtureOf();
    fixture.hold = ['/api/projects/p1'];
    const test = await mount(fixture);
    pick(select(test, 'cxa-ai-default'), 'zenith/deep');
    save(test);
    save(test);
    await settle();
    expect(patches(fixture)).toHaveLength(1);
    fixture.held[0].release();
    await settle();
    expect(patches(fixture)).toHaveLength(1);
  });

  it('shows a conflict in the form alert and keeps the choices', async () => {
    const fixture = fixtureOf();
    fixture.route = ({ method, url }) => (method === 'PATCH' && url.pathname === '/api/projects/p1' ? { status: 409, data: { error: 'Settings changed. Refresh and retry.' } } : undefined);
    const test = await mount(fixture);
    pick(select(test, 'cxa-ai-default'), 'zenith/deep');
    save(test);
    await settle();
    expect(text(test.root.querySelector('.form-alert'))).toBe('Settings changed. Refresh and retry.');
    expect(select(test, 'cxa-ai-default').value).toBe('zenith/deep');
    expect(text(test.root.querySelector('.form-status'))).toBe('');
  });

  it('never shows a raw validator prefix', async () => {
    const fixture = fixtureOf();
    fixture.route = ({ method }) => (method === 'PATCH' ? { status: 400, data: { error: '[body.aiSettings] model is not in the catalog' } } : undefined);
    const test = await mount(fixture);
    pick(select(test, 'cxa-ai-default'), 'zenith/deep');
    save(test);
    await settle();
    expect(text(test.root.querySelector('.form-alert'))).toBe('Model is not in the catalog.');
  });
});

describe('leaving with unsaved changes', () => {
  it('asks before leaving once a choice changed and not before', async () => {
    const test = await mount(fixtureOf());
    const state = await import('./state');
    let proceeded = 0;
    state.guardNavigation(() => { proceeded += 1; });
    expect(proceeded).toBe(1);
    pick(select(test, 'cxa-ai-default'), 'zenith/deep');
    state.guardNavigation(() => { proceeded += 1; });
    expect(proceeded).toBe(1);
    expect(test.root.querySelector('[aria-modal="true"]')).not.toBeNull();
  });

  it('stops asking after a save and after the screen is gone', async () => {
    const test = await mount(fixtureOf());
    const state = await import('./state');
    pick(select(test, 'cxa-ai-default'), 'zenith/deep');
    save(test);
    await settle();
    let proceeded = 0;
    state.guardNavigation(() => { proceeded += 1; });
    expect(proceeded).toBe(1);
    pick(select(test, 'cxa-ai-default'), '');
    await test.destroy();
    state.guardNavigation(() => { proceeded += 1; });
    expect(proceeded).toBe(2);
  });
});

describe('ai analysis page for a member', () => {
  it('shows the analysis state and the models read-only', async () => {
    const settings = JSON.stringify({ default: 'zenith/deep' });
    const test = await mount(fixtureOf({ ai_settings: settings }), { member: true });
    expect(test.root.querySelector('select')).toBeNull();
    expect(test.root.querySelector('details')).toBeNull();
    expect(test.root.querySelector('form')).toBeNull();
    expect(test.root.querySelector('button')).toBeNull();
    const content = text(test.root.querySelector('.cx-page'));
    expect(content).toContain('AI analysis is on for this app.');
    expect(content).toContain('Summarize reports · Deep One');
    expect(content).toContain('Read screenshots · Testosaurus default');
    expect(content).toContain('AI models and fixes are managed by the workspace owner.');
  });

  it('names no model it cannot identify when the catalogue did not load', async () => {
    const fixture = fixtureOf({ ai_settings: JSON.stringify({ default: 'zenith/deep' }) });
    fixture.failPaths = ['/api/models'];
    const test = await mount(fixture, { member: true });
    const content = text(test.root.querySelector('.cx-page'));
    expect(content).toContain('Summarize reports');
    expect(content).not.toContain('custom model');
    expect(content).toContain('Read screenshots · Testosaurus default');
  });

  it('says analysis is off when it is off', async () => {
    const test = await mount(fixtureOf({ distill_enabled: false }), { member: true });
    expect(text(test.root.querySelector('.cx-page'))).toContain('AI analysis is off for this app.');
    expect(text(test.root.querySelector('.cx-page'))).toContain('Summarize reports · Testosaurus default');
  });
});

describe('copy', () => {
  it('uses no banned words anywhere on the page, collapsed sections included', async () => {
    const settings = JSON.stringify({ roles: [{ slug: 'deep', label: 'Deep dive', model: 'zenith/deep' }], categories: { bug: 'deep' } });
    const test = await mount(fixtureOf({ ai_settings: settings }, AI_USAGE));
    const content = test.root.querySelector('.cx-page')!.textContent ?? '';
    for (const word of FORBIDDEN) expect(content, String(word)).not.toMatch(word);
    const member = await mount(fixtureOf({ ai_settings: settings }), { member: true });
    const memberContent = member.root.querySelector('.cx-page')!.textContent ?? '';
    for (const word of FORBIDDEN) expect(memberContent, String(word)).not.toMatch(word);
  });

  it('shows no model id anywhere in the page text, option labels or aria text', async () => {
    const settings = JSON.stringify({ roles: [{ slug: 'deep', label: 'Deep dive', model: 'zenith/deep' }], categories: { bug: 'deep' }, vision: 'ghost/model' });
    const test = await mount(fixtureOf({ ai_settings: settings }, AI_USAGE));
    const page = test.root.querySelector('.cx-page')!;
    const ids = [...MODELS.map((model) => model.id), 'ghost/model'];
    for (const id of ids) expect(page.textContent ?? '', id).not.toContain(id);
    const labelled = Array.from(page.querySelectorAll('[aria-label]')).map((node) => node.getAttribute('aria-label') ?? '');
    for (const id of ids) for (const value of labelled) expect(value).not.toContain(id);
  });

  it('names the default model by its label on the current-model lines', async () => {
    const test = await mount(fixtureOf({}, AI_USAGE));
    expect(text(test.root.querySelector('#cxa-ai-default-current'))).toBe('currently Big Model');
    expect(text(test.root.querySelector('#cxa-ai-vision-current'))).toBe('currently Big Model');
  });

  it('leaves the current-model line out when the catalogue entry has no label', async () => {
    const fixture = fixtureOf({}, AI_USAGE);
    fixture.responses['/api/models'] = { default: 'acme/big', models: MODELS.map((model) => (model.id === 'acme/big' ? { ...model, label: '' } : model)) };
    const test = await mount(fixture);
    expect(test.root.querySelector('#cxa-ai-default-current')!.hasAttribute('hidden')).toBe(true);
    expect(text(test.root.querySelector('#cxa-ai-default-current'))).toBe('');
    expect(test.root.querySelector('#cxa-ai-default-current')!.textContent).not.toContain('acme');
  });

  it('names the allowance as included AI analysis, with and without an included amount', async () => {
    const test = await mount(fixtureOf({}, AI_USAGE));
    expect(text(test.root.querySelector('#cxa-ai-usage'))).toBe('€0.02 of €1.00 included AI analysis used this month · billing & usage');
    expect(text(test.root.querySelector('#cxa-ai-usage'))).not.toContain('credit');
    const open = { resources: [{ ...AI_USAGE.resources[0], included: -1 }] };
    const unlimited = await mount(fixtureOf({}, open));
    expect(text(unlimited.root.querySelector('#cxa-ai-usage'))).toBe('€0.02 of AI analysis used this month · billing & usage');
  });

  it('writes sub-cent costs as <€0.01 in the cost line', async () => {
    const fixture = fixtureOf();
    fixture.responses['/api/models'] = { default: 'acme/big', models: [{ ...MODELS[0], inMicrosPerTok: 0.1, outMicrosPerTok: 0.4 }] };
    const test = await mount(fixture);
    expect(text(test.root.querySelector('#cxa-ai-cost'))).toBe('About <€0.01 per report with these models · at most <€0.01 for a very long report.');
  });

  it('labels and prompts the two add-a-role inputs by what their buttons add', async () => {
    const test = await mount(fixtureOf({}, AI_USAGE));
    const category = test.root.querySelector<HTMLInputElement>('#cxa-ai-new-category-role')!;
    const fix = test.root.querySelector<HTMLInputElement>('#cxa-ai-new-fix-role')!;
    expect(category.getAttribute('aria-label')).toBe('Name of the category role to add');
    expect(category.getAttribute('placeholder')).toBe('name of the new category role');
    expect(fix.getAttribute('aria-label')).toBe('Name of the fix setup to add');
    expect(fix.getAttribute('placeholder')).toBe('name of the new fix setup');
  });

  it('indents the advanced sections to the card heading edge', async () => {
    const { consoleWidgetAiStyles } = await import('./console-widget-ai-styles');
    const { consoleKitStyles } = await import('./console-kit-styles');
    expect(consoleKitStyles).toMatch(/\.cxk-card \{[^}]*padding: 20px 24px/);
    expect(consoleWidgetAiStyles).toMatch(/\.cxa-ai-advanced > \.cxk-disclosure \{ padding: var\(--sp-3\) 24px; \}/);
    expect(consoleWidgetAiStyles).toMatch(/max-width: 640px[\s\S]*\.cxa-ai-advanced > \.cxk-disclosure \{ padding: var\(--sp-3\) var\(--sp-4\); \}/);
  });

  it('keeps the advanced tag inline after the summary text and the page at the console width', async () => {
    const { consoleWidgetAiStyles } = await import('./console-widget-ai-styles');
    const { consoleAppSettingsStyles } = await import('./console-app-settings-styles');
    for (const page of ['cxa-ai', 'cxu-int']) {
      expect(consoleAppSettingsStyles).toContain(`.${page} .cxk-disclosure-summary .tag`);
    }
    expect(consoleAppSettingsStyles).toMatch(/\.cxk-disclosure-summary > \*[^{]*\{[^}]*display: inline/);
    expect(consoleAppSettingsStyles).toMatch(/\.cxk-disclosure-summary[^{>.]*\{[^}]*display: block/);
    expect(consoleWidgetAiStyles).not.toMatch(/\n\.cxa-ai \{[^}]*max-width/);
    expect(consoleWidgetAiStyles).toMatch(/\.cxa-ai \{ box-sizing: border-box; min-width: 0; \}/);
    expect(consoleWidgetAiStyles).not.toMatch(/cxa-widget|#widget-section|\.widget-/);
  });
});

describe('loading', () => {
  it('shows a retryable error when the app list does not load', async () => {
    const fixture = fixtureOf();
    fixture.failPaths = ['/api/projects'];
    const test = await mount(fixture);
    expect(test.root.querySelector('.load-error')).not.toBeNull();
    expect(test.root.querySelector('#cxa-ai-default')).toBeNull();
  });

  it('hands an expired session to the shell', async () => {
    const fixture = fixtureOf();
    fixture.route = ({ url }) => (url.pathname === '/api/models' ? { status: 401, data: { error: 'unauthorized' } } : undefined);
    const test = await mount(fixture);
    expect(test.calls.authErrors).toBeGreaterThan(0);
  });
});

describe('sorting model lock on Free and Pro', () => {
  const SORTED = { id: 'ai_reports', kind: 'metered', label: 'AI-sorted reports', unit: 'report', description: '', usage: 12, usageLabel: '12', included: 100, remaining: 88, chargedMicros: 0, period: '2026-10', alertThresholdPct: 80, alertable: false, behavior: '', requiredPlan: null };

  for (const plan of ['free', 'pro']) {
    it(`hides the sorting model pickers and says the model is included on ${plan}`, async () => {
      const test = await mount(fixtureOf({ ai_settings: JSON.stringify({ default: 'acme/tiny-vision' }) }, { plan, resources: [SORTED] }));
      expect(test.root.querySelector('#cxa-ai-default')).toBeNull();
      expect(test.root.querySelector('#cxa-ai-vision')).toBeNull();
      expect(test.root.querySelector('#cxa-ai-categories')).toBeNull();
      expect(text(test.root.querySelector('#cxa-ai-locked'))).toBe('AI sorting uses Big Model and is included in your plan.');
      expect(text(test.root.querySelector('#cxa-ai-usage'))).toBe('12 of 100 AI-sorted reports used this month · billing & usage');
      expect(test.root.querySelector('#cxa-ai-fixes')).not.toBeNull();
      expect(test.root.textContent ?? '').not.toMatch(/credit|per report with these models/);
    });
  }

  it('does not send a stored non-default sorting model when saving', async () => {
    const fixture = fixtureOf({ ai_settings: JSON.stringify({ default: 'acme/tiny-vision' }) }, { plan: 'free', resources: [SORTED] });
    const test = await mount(fixture);
    const toggle = test.root.querySelector<HTMLInputElement>('#cxa-ai-distill')!;
    toggle.checked = false;
    toggle.dispatchEvent(new Event('change', { bubbles: true }));
    save(test);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const sent = patches(fixture)[0]?.body as { ai_settings?: unknown } | undefined;
    expect(JSON.stringify(sent)).not.toContain('acme/tiny-vision');
  });

  it('keeps the pickers for internal accounts', async () => {
    const test = await mount(fixtureOf({}, { plan: 'enterprise', access: { kind: 'internal' }, resources: [SORTED] }));
    expect(test.root.querySelector('#cxa-ai-default')).not.toBeNull();
    expect(test.root.querySelector('#cxa-ai-locked')).toBeNull();
  });
});
