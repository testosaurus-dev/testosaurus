// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONNECT_DOMAIN_LIMIT } from './connect-state';
import { createServer, mountManual } from './console-setup-manual-test-kit';
import type { ManualTest } from './console-setup-manual-test-kit';
import { settle, shutdown, text } from './console-test-kit';

let current: ManualTest | null = null;

afterEach(async () => {
  vi.restoreAllMocks();
  await current?.destroy();
  current = null;
  await shutdown();
});

async function start(options: Parameters<typeof mountManual>[0] = {}): Promise<ManualTest> {
  current = await mountManual(options);
  current.mount();
  await settle();
  return current;
}

function type(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

function heading(test: ManualTest): string {
  return text(test.root.querySelector('h1')).replace(/^›\s*/, '');
}

function nameInput(test: ManualTest): HTMLInputElement {
  return test.root.querySelector<HTMLInputElement>('#cxq-name')!;
}

function addressInputs(test: ManualTest): HTMLInputElement[] {
  return Array.from(test.root.querySelectorAll<HTMLInputElement>('input[id^="cxq-host-"]'));
}

function primary(test: ManualTest): HTMLButtonElement {
  return test.root.querySelector<HTMLButtonElement>('button[type="submit"]')!;
}

async function submit(test: ManualTest): Promise<void> {
  primary(test).click();
  await settle();
}

describe('manual setup step 1: name', () => {
  it('puts the address hint under its field and keeps every label on one line', async () => {
    const { consoleSetupManualStyles } = await import('./console-setup-manual-styles');
    expect(consoleSetupManualStyles).toContain('.cxq-manual .ui-field .ui-field-row { display: contents; }');
    expect(consoleSetupManualStyles).toMatch(/\.ui-field-control \{ order: 1; \}/);
    expect(consoleSetupManualStyles).toMatch(/\.ui-field-hint \{ order: 2;/);
  });

  it('shows the heading, the step strip and the fields with their copy', async () => {
    const test = await start();
    expect(heading(test)).toBe('name your app');
    expect(test.shadow.activeElement).toBe(test.root.querySelector('h1'));
    expect(Array.from(test.canvas.foot.querySelectorAll('li')).map((item) => text(item))).toEqual(['› 1 name', '2 install', '3 verify']);
    expect(test.canvas.foot.querySelector('[aria-current="step"]')?.textContent).toContain('1 name');
    expect(text(test.root.querySelector('label[for="cxq-name"]'))).toBe('app name');
    expect(nameInput(test).placeholder).toBe('e.g. My App');
    expect(text(test.root.querySelector('label[for="cxq-host-1"]'))).toBe('where it runs');
    expect(text(test.root.querySelector('#cxq-host-1-hint'))).toBe('host only, like app.example.com · localhost works on any port');
    expect(text(primary(test))).toContain('Create app');
    expect(test.root.querySelector('form')?.hasAttribute('novalidate')).toBe(true);
    expect(text(test.root)).toContain('+ add another');
    expect(text(test.root)).toContain('finish later');
  });

  it('asks for a name before it creates anything and focuses the field', async () => {
    const test = await start();
    await submit(test);
    expect(text(test.root.querySelector('#cxq-name-error'))).toBe('Give your app a name.');
    expect(test.shadow.activeElement).toBe(nameInput(test));
    expect(test.requests('POST', '/api/projects')).toHaveLength(0);
    expect(test.calls.appCreated).toHaveLength(0);
  });

  it('turns a pasted URL into its host and says so, only when the value changed', async () => {
    const test = await start();
    const [address] = addressInputs(test);
    type(address, 'http://localhost:5174/path');
    expect(text(test.root.querySelector('#cxq-host-1')!.closest('.ui-field')!.querySelector('.cxq-saved'))).toBe('Saved as localhost (we keep the host only).');
    type(address, 'app.example.com');
    expect(text(test.root.querySelector('.cxq-saved'))).toBe('');
    type(address, 'HTTPS://App.Example.com:8443/x');
    expect(text(test.root.querySelector('.cxq-saved'))).toBe('Saved as app.example.com (we keep the host only).');
  });

  it('shows the localhost note only while localhost is in the list', async () => {
    const test = await start();
    const note = test.root.querySelector<HTMLElement>('.cxq-address-tools .cxq-note')!;
    expect(note.hidden).toBe(true);
    type(addressInputs(test)[0], 'localhost:5173');
    expect(note.hidden).toBe(false);
    expect(text(note)).toBe('127.0.0.1 is a different host from localhost: add it too if you use it.');
    type(addressInputs(test)[0], 'app.example.com');
    expect(note.hidden).toBe(true);
  });

  it('adds address fields up to the limit and ignores empty ones', async () => {
    const test = await start();
    const add = Array.from(test.root.querySelectorAll<HTMLButtonElement>('button')).find((item) => text(item) === '+ add another')!;
    add.click();
    await settle();
    expect(addressInputs(test)).toHaveLength(2);
    expect(text(test.root.querySelector('label[for="cxq-host-2"]'))).toBe('another address');
    expect(test.shadow.activeElement).toBe(addressInputs(test)[1]);
    for (let index = 2; index < CONNECT_DOMAIN_LIMIT; index += 1) add.click();
    expect(addressInputs(test)).toHaveLength(CONNECT_DOMAIN_LIMIT);
    expect(add.hidden).toBe(true);
  });

  it('creates the app once, saves the hosts that were given and moves to the install step', async () => {
    const test = await start();
    const add = Array.from(test.root.querySelectorAll<HTMLButtonElement>('button')).find((item) => text(item) === '+ add another')!;
    add.click();
    add.click();
    type(nameInput(test), 'Smoke Manual');
    type(addressInputs(test)[0], 'http://localhost:5174/path');
    type(addressInputs(test)[2], 'app.example.com');
    await submit(test);
    expect(test.requests('POST', '/api/projects')).toEqual([{ url: '/api/projects', body: { name: 'Smoke Manual' } }]);
    expect(test.requests('PATCH', `/api/projects/p7`)).toEqual([{ url: '/api/projects/p7', body: { domains: 'localhost, app.example.com' } }]);
    expect(test.calls.appCreated).toHaveLength(1);
    expect(test.calls.appCreated[0]).toMatchObject({ id: 'p7', name: 'Smoke Manual', domains: 'localhost, app.example.com' });
    expect(heading(test)).toBe('add the widget');
    expect(test.screen.calls.appsChanged).toBe(0);
  });

  it('keeps the casing of the name the person typed in the terminal', async () => {
    const test = await start();
    type(nameInput(test), 'Smoke Manual');
    type(addressInputs(test)[0], 'localhost');
    await submit(test);
    const lines = Array.from(test.canvas.terminal!.element.querySelectorAll('.cxc-line')).map((line) => text(line));
    expect(lines.some((line) => line.includes('created Smoke Manual'))).toBe(true);
  });

  it('does not touch the domains when none were given', async () => {
    const test = await start();
    type(nameInput(test), 'Smoke Manual');
    await submit(test);
    expect(test.requests('PATCH', '/api/projects/p7')).toHaveLength(0);
    expect(heading(test)).toBe('add the widget');
  });

  it('keeps the app when the domains fail, locks the name and never posts twice', async () => {
    const server = createServer();
    server.domainFailures = 1;
    const test = await start({ server });
    type(nameInput(test), 'Smoke Manual');
    type(addressInputs(test)[0], 'localhost');
    await submit(test);
    expect(test.requests('POST', '/api/projects')).toHaveLength(1);
    expect(test.calls.appCreated).toHaveLength(1);
    expect(nameInput(test).disabled).toBe(true);
    expect(text(primary(test))).toContain('continue');
    expect(text(test.root.querySelector('[role="alert"].form-alert'))).toContain('Your app is created, but its addresses weren\'t saved.');
    expect(Array.from(test.root.querySelectorAll('button')).some((item) => text(item) === 'back')).toBe(false);
    expect(heading(test)).toBe('name your app');
    await submit(test);
    expect(test.requests('POST', '/api/projects')).toHaveLength(1);
    expect(test.requests('PATCH', '/api/projects/p7')).toHaveLength(2);
    expect(test.calls.appCreated).toHaveLength(1);
    expect(heading(test)).toBe('add the widget');
  });

  it('names the plan limit from the status snapshot and links to plans', async () => {
    const server = createServer();
    server.createFailure = { status: 403, data: { error: 'app limit reached for your plan' } };
    const test = await start({ server, apps: { count: 3, limit: 3 } });
    type(nameInput(test), 'Fourth');
    await submit(test);
    expect(text(test.root.querySelector('.form-alert'))).toBe("You've reached your plan's limit of 3 apps.");
    const link = test.root.querySelector<HTMLAnchorElement>('.cxq-limit a')!;
    expect(text(link)).toBe('see plans ↗');
    expect(link.getAttribute('href')).toContain('section=billing');
    expect(test.calls.appCreated).toHaveLength(0);
    expect(test.requests('POST', '/api/projects')).toHaveLength(1);
    expect(heading(test)).toBe('name your app');
  });

  it('says 1 app, not 1 apps, when the plan allows a single app', async () => {
    const server = createServer();
    server.createFailure = { status: 403, data: { error: 'app limit reached for your plan' } };
    const test = await start({ server, apps: { count: 1, limit: 1 } });
    type(nameInput(test), 'Second');
    await submit(test);
    expect(text(test.root.querySelector('.form-alert'))).toBe("You've reached your plan's limit of 1 app.");
  });

  it('leaves the number out when the plan limit is unknown', async () => {
    const server = createServer();
    server.createFailure = { status: 403, data: { error: 'app limit reached for your plan' } };
    const test = await start({ server, apps: { count: 3, limit: null } });
    type(nameInput(test), 'Fourth');
    await submit(test);
    expect(text(test.root.querySelector('.form-alert'))).toBe("You've reached your plan's app limit.");
  });

  it('maps other failures without raw server text', async () => {
    const server = createServer();
    server.createFailure = { status: 500, data: { error: 'boom' } };
    const test = await start({ server });
    type(nameInput(test), 'Smoke Manual');
    await submit(test);
    expect(text(test.root.querySelector('.form-alert'))).toBe('Something went wrong on our side. Try again in a minute.');
  });

  it('goes back to the choice only before the app exists and offers finish later', async () => {
    const test = await start();
    const back = Array.from(test.root.querySelectorAll<HTMLButtonElement>('button')).find((item) => text(item) === 'back')!;
    back.click();
    expect(test.calls.choosePath).toEqual([null]);
    Array.from(test.root.querySelectorAll<HTMLButtonElement>('button')).find((item) => text(item) === 'finish later')!.click();
    expect(test.calls.finishLater).toBe(1);
  });

  it('reports an expired session to the shell', async () => {
    const test = await start();
    test.server.createFailure = { status: 401, data: { error: 'unauthorized' } };
    type(nameInput(test), 'Smoke Manual');
    await submit(test);
    expect(test.screen.calls.authErrors).toBe(1);
  });

  it('uses only builder words', async () => {
    const test = await start();
    expect(text(test.root)).not.toMatch(/project|submission|distillation|bootstrap token|connections|issue destinations|management key|server default|overage/i);
  });

  it('removes its step strip when the path is left', async () => {
    const test = await start();
    expect(test.canvas.foot.querySelector('.cxc-steps')).not.toBeNull();
    test.controller.abort();
    expect(test.canvas.foot.querySelector('.cxc-steps')).toBeNull();
  });
});
