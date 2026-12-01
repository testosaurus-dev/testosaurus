// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project } from './api';
import { createFixture, installFetch, settle } from './console-test-kit';
import type { Fixture, FixtureReply, FixtureRequest } from './console-test-kit';

let build: typeof import('./settings-project-installation').buildTurnstileCard;
let fixture: Fixture;
let authErrors: number;

beforeAll(async () => {
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  ({ buildTurnstileCard: build } = await import('./settings-project-installation'));
});

beforeEach(() => {
  localStorage.clear();
  authErrors = 0;
});

afterEach(() => {
  vi.restoreAllMocks();
});

function projectFixture(over: Partial<Project> = {}): Project {
  return {
    id: 'p1',
    name: 'Demo',
    created_at: '2026-01-01T00:00:00Z',
    turnstile_source: null,
    turnstile_mode: null,
    notify_new: true,
    notify_high_severity: true,
    notify_failed_distill: true,
    ...over
  };
}

function serve(route?: (request: FixtureRequest) => FixtureReply | undefined): void {
  fixture = createFixture({ route });
  installFetch(fixture);
}

function patches(): Array<{ url: string; body: unknown }> {
  return fixture.requests.filter((request) => request.method === 'PATCH' && request.url.includes('/api/projects/p1'));
}

function mountCard(project: Project): HTMLElement {
  const container = document.createElement('div');
  const ctx = {
    container,
    isCurrent: () => true,
    onAuthError: () => { authErrors += 1; },
    projectId: project.id,
    onProjectChanged: () => {},
    onDeleted: () => {},
    onGoIntegrations: () => {}
  };
  container.append(build(ctx, project));
  document.body.append(container);
  return container;
}

describe('settings turnstile widget mode', () => {
  it('renders the mode select initialized from turnstile_mode for auto-provisioned apps', () => {
    serve();
    const container = mountCard(projectFixture({ turnstile_source: 'auto', turnstile_mode: 'managed' }));
    const select = container.querySelector('#turnstile-mode-p1') as HTMLSelectElement | null;
    expect(select).not.toBeNull();
    expect(select?.value).toBe('managed');
    const options = [...(select?.querySelectorAll('option') ?? [])].map((o) => o.getAttribute('value'));
    expect(options).toEqual(['invisible', 'managed']);
    expect(container.querySelector('#turnstile-mode-note-p1')).toBeNull();
  });

  it('defaults the mode select to invisible when turnstile_mode is null', () => {
    serve();
    const container = mountCard(projectFixture());
    const select = container.querySelector('#turnstile-mode-p1') as HTMLSelectElement | null;
    expect(select).not.toBeNull();
    expect(select?.value).toBe('invisible');
  });

  it('PATCHes turnstileMode when the select changes and confirms in the status line', async () => {
    serve();
    const container = mountCard(projectFixture());
    const select = container.querySelector('#turnstile-mode-p1') as HTMLSelectElement;
    select.value = 'managed';
    select.dispatchEvent(new Event('change'));
    await settle();
    expect(patches()).toHaveLength(1);
    expect(patches()[0].body).toEqual({ turnstileMode: 'managed' });
    expect(container.querySelector('#turnstile-mode-status-p1')?.textContent).toBe('Saved.');
  });

  it('shows the server error in the status line when the PATCH fails', async () => {
    serve(({ method, url }) => (method === 'PATCH' && url.pathname === '/api/projects/p1' ? { status: 400, data: { error: 'invalid turnstile mode' } } : undefined));
    const container = mountCard(projectFixture());
    const select = container.querySelector('#turnstile-mode-p1') as HTMLSelectElement;
    select.value = 'managed';
    select.dispatchEvent(new Event('change'));
    await settle();
    expect(container.querySelector('#turnstile-mode-status-p1')?.textContent).toBe('invalid turnstile mode');
  });

  it('hides the mode select and hint when the BYOK toggle is switched on', () => {
    serve();
    const container = mountCard(projectFixture({ turnstile_source: 'auto', turnstile_mode: 'invisible' }));
    const row = container.querySelector('#turnstile-mode-row-p1') as HTMLElement;
    const hint = container.querySelector('#turnstile-mode-hint-p1') as HTMLElement;
    expect(row).not.toBeNull();
    expect(hint).not.toBeNull();
    expect(row.hidden).toBe(false);
    expect(hint.hidden).toBe(false);
    expect(container.querySelector('#byok-note-p1')?.textContent).toBe('Testosaurus protects this app with its shared Turnstile widget for the selected mode.');
    const toggle = container.querySelector('#byok-toggle-p1') as HTMLInputElement;
    toggle.checked = true;
    toggle.dispatchEvent(new Event('change'));
    expect(row.hidden).toBe(true);
    expect(hint.hidden).toBe(true);
    expect((container.querySelector('#byok-fields-p1') as HTMLElement).hidden).toBe(false);
    expect((container.querySelector('#byok-note-p1') as HTMLElement).hidden).toBe(true);
    toggle.checked = false;
    toggle.dispatchEvent(new Event('change'));
    expect(row.hidden).toBe(false);
    expect(hint.hidden).toBe(false);
  });

  it('surfaces the BYOK save status in a visible element after toggling BYOK on', async () => {
    serve();
    const container = mountCard(projectFixture({ turnstile_source: 'auto', turnstile_mode: 'invisible' }));
    const toggle = container.querySelector('#byok-toggle-p1') as HTMLInputElement;
    toggle.checked = true;
    toggle.dispatchEvent(new Event('change'));
    (container.querySelector('#project-sitekey-p1') as HTMLInputElement).value = 'site-key';
    (container.querySelector('#project-secret-p1') as HTMLInputElement).value = 'secret';
    (container.querySelector('#turnstile-save-p1') as HTMLButtonElement).click();
    await settle();
    const statuses = container.querySelectorAll('#turnstile-status-p1');
    expect(statuses).toHaveLength(1);
    const status = statuses[0] as HTMLElement;
    expect(status.textContent).toBe('Saved.');
    const fields = status.closest('#byok-fields-p1') as HTMLElement | null;
    expect(fields).not.toBeNull();
    expect(fields?.hidden).toBe(false);
  });

  it('asks for both the site key and the secret before it saves', async () => {
    serve();
    const container = mountCard(projectFixture({ turnstile_source: 'byok', turnstile_sitekey: 'key' }));
    (container.querySelector('#turnstile-save-p1') as HTMLButtonElement).click();
    await settle();
    expect(container.querySelector('#turnstile-status-p1')?.textContent).toBe('Both site key and secret are required.');
    expect(patches()).toHaveLength(0);
  });

  it('hides the Cloudflare dashboard note when BYOK is switched off', () => {
    serve();
    const container = mountCard(projectFixture({ turnstile_source: 'byok', turnstile_sitekey: 'key' }));
    const note = container.querySelector('#turnstile-mode-note-p1') as HTMLElement;
    expect(note).not.toBeNull();
    expect(note.hidden).toBe(false);
    const toggle = container.querySelector('#byok-toggle-p1') as HTMLInputElement;
    toggle.checked = false;
    toggle.dispatchEvent(new Event('change'));
    expect(note.hidden).toBe(true);
  });

  it('shows a Cloudflare dashboard note instead of the control for BYOK apps', () => {
    serve();
    const container = mountCard(projectFixture({ turnstile_source: 'byok', turnstile_sitekey: 'key' }));
    expect(container.querySelector('#turnstile-mode-p1')).toBeNull();
    const note = container.querySelector('#turnstile-mode-note-p1');
    expect(note).not.toBeNull();
    expect(note?.textContent).toContain('Cloudflare dashboard');
  });

  it('shows the invisible-mode nudge for auto apps currently on managed mode', () => {
    serve();
    const container = mountCard(projectFixture({ turnstile_source: 'auto', turnstile_mode: 'managed' }));
    const nudge = container.querySelector('#turnstile-nudge-p1');
    expect(nudge).not.toBeNull();
    expect(nudge?.textContent).toContain('interactive checkbox');
    expect(container.querySelector('#turnstile-nudge-switch-p1')).not.toBeNull();
    expect(container.querySelector('#turnstile-nudge-dismiss-p1')).not.toBeNull();
  });

  it('does not show the nudge when the app is already on invisible mode', () => {
    serve();
    const container = mountCard(projectFixture({ turnstile_source: 'auto', turnstile_mode: 'invisible' }));
    expect(container.querySelector('#turnstile-nudge-p1')).toBeNull();
  });

  it('does not show the nudge for BYOK apps even on managed mode', () => {
    serve();
    const container = mountCard(projectFixture({ turnstile_source: 'byok', turnstile_sitekey: 'key', turnstile_mode: 'managed' }));
    expect(container.querySelector('#turnstile-nudge-p1')).toBeNull();
  });

  it('does not show the nudge after it was dismissed for this app', () => {
    localStorage.setItem('tsto-turnstile-nudge-dismissed-p1', '1');
    serve();
    const container = mountCard(projectFixture({ turnstile_source: 'auto', turnstile_mode: 'managed' }));
    expect(container.querySelector('#turnstile-nudge-p1')).toBeNull();
  });

  it('switches to invisible from the nudge and hides it once saved', async () => {
    serve();
    const container = mountCard(projectFixture({ turnstile_source: 'auto', turnstile_mode: 'managed' }));
    (container.querySelector('#turnstile-nudge-switch-p1') as HTMLButtonElement).click();
    await settle();
    expect(patches()).toHaveLength(1);
    expect(patches()[0].body).toEqual({ turnstileMode: 'invisible' });
    expect(container.querySelector('#turnstile-nudge-p1')).toBeNull();
    expect((container.querySelector('#turnstile-mode-p1') as HTMLSelectElement).value).toBe('invisible');
  });

  it('dismisses the nudge persistently without PATCHing', async () => {
    serve();
    const container = mountCard(projectFixture({ turnstile_source: 'auto', turnstile_mode: 'managed' }));
    (container.querySelector('#turnstile-nudge-dismiss-p1') as HTMLButtonElement).click();
    await settle();
    expect(localStorage.getItem('tsto-turnstile-nudge-dismissed-p1')).toBe('1');
    expect(container.querySelector('#turnstile-nudge-p1')).toBeNull();
    expect(patches()).toHaveLength(0);
  });

  it('asks BYOK users to add the dashboard host to their widget hostnames', () => {
    serve();
    const container = mountCard(projectFixture({ turnstile_source: 'auto', turnstile_mode: 'invisible', turnstile_sitekey: '0x4AAAAAAAPLATFORMINVIS0' }));
    const hint = container.querySelector('#byok-hint-p1') as HTMLElement;
    expect(hint.textContent).toBe("Add localhost to your widget's hostnames in Cloudflare.");
    expect(hint.hidden).toBe(true);
    expect((container.querySelector('#project-sitekey-p1') as HTMLInputElement).value).toBe('');
    const toggle = container.querySelector('#byok-toggle-p1') as HTMLInputElement;
    toggle.checked = true;
    toggle.dispatchEvent(new Event('change'));
    expect(hint.hidden).toBe(false);
  });

  it('shows the bot protection warning only while protection is not ready', () => {
    const cases: Array<[Partial<Project>, boolean]> = [
      [{ turnstile_source: 'auto', domains: 'app.example.com' }, true],
      [{ turnstile_source: 'auto' }, true],
      [{ turnstile_source: 'auto', domains: 'app.example.com', turnstile_sitekey: '0x4AAAAAAAPLATFORMINVIS0' }, false],
      [{ turnstile_source: 'byok', turnstile_sitekey: '0x4AAAAAAABYOKKEY0000000' }, false]
    ];
    for (const [over, shown] of cases) {
      serve();
      const container = mountCard(projectFixture(over));
      const warning = container.querySelector('#provision-warn-p1') as HTMLElement;
      expect(warning.hidden).toBe(!shown);
      if (shown) expect(warning.textContent).toContain("Bot protection isn't set up yet, so the widget can't send reports.");
    }
  });

  it('retries bot protection once and hides the warning without reloading the page', async () => {
    serve(({ method, url }) => (method === 'POST' && url.pathname.includes('/provision-turnstile') ? { status: 200, data: { ok: true, sitekey: '0x4AAAAAAAPLATFORMINVIS0' } } : undefined));
    const project = projectFixture({ turnstile_source: 'auto', domains: 'app.example.com' });
    const container = mountCard(project);
    (container.querySelector('#provision-retry-p1') as HTMLButtonElement).click();
    await settle();
    expect(fixture.requests.filter((request) => request.url.includes('/provision-turnstile'))).toHaveLength(1);
    expect((container.querySelector('#provision-warn-p1') as HTMLElement).hidden).toBe(true);
    expect(project.turnstile_sitekey).toBe('0x4AAAAAAAPLATFORMINVIS0');
  });

  it('keeps the bot protection warning and shows the server error when the retry fails', async () => {
    serve(({ url }) => (url.pathname.includes('/provision-turnstile') ? { status: 503, data: { error: 'Bot protection is not available yet. Try again later.' } } : undefined));
    const container = mountCard(projectFixture({ turnstile_source: 'auto', domains: 'app.example.com' }));
    (container.querySelector('#provision-retry-p1') as HTMLButtonElement).click();
    await settle();
    expect((container.querySelector('#provision-warn-p1') as HTMLElement).hidden).toBe(false);
    expect(container.querySelector('#provision-status-p1')?.textContent).toBe('Bot protection is not available yet. Try again later.');
  });

  it('hands an expired session to the shell instead of showing a status', async () => {
    serve(({ method, url }) => (method === 'PATCH' && url.pathname === '/api/projects/p1' ? { status: 401, data: { error: 'unauthorized' } } : undefined));
    const container = mountCard(projectFixture());
    const select = container.querySelector('#turnstile-mode-p1') as HTMLSelectElement;
    select.value = 'managed';
    select.dispatchEvent(new Event('change'));
    await settle();
    expect(authErrors).toBe(1);
    expect(container.querySelector('#turnstile-mode-status-p1')?.textContent).toBe('');
  });
});
