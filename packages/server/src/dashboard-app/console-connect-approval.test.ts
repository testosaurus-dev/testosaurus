// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConnectApiError } from './connect-api';
import type { ConnectPendingLookup } from './connect-api';
import { clearConnectRequest, readConnectRequest } from './connect-state';
import { APPROVED, SHOP, armEnter, bootConnect, fail, has, ok, pending, press, q, qa, setChecked, typeInto } from './console-connect-approval-test-kit';
import type { ConnectKit, ConnectKitOptions } from './console-connect-approval-test-kit';
import { clockSeconds } from './console-issue-model';
import { createFixture, settle, shutdown, text } from './console-test-kit';

vi.hoisted(() => {
  document.body.append(Object.assign(document.createElement('div'), { id: 'root' }));
});

afterEach(async () => {
  vi.useRealTimers();
  vi.doUnmock('./console-connect-result');
  await shutdown();
  vi.restoreAllMocks();
  clearConnectRequest();
});

const region = (code: string): string => new Intl.DisplayNames(undefined, { type: 'region' }).of(code) ?? code;

function card(over: Partial<ConnectPendingLookup> = {}, options: ConnectKitOptions = {}): Promise<ConnectKit> {
  return bootConnect({ lookup: ok(pending(over)), ...options });
}

function radios(kit: ConnectKit): HTMLInputElement[] {
  return qa<HTMLInputElement>(kit, 'input[name="cxn-app"]');
}

function checkedRadio(kit: ConnectKit): string | null {
  return radios(kit).find((radio) => radio.checked)?.value ?? null;
}

function hostBoxes(kit: ConnectKit): HTMLInputElement[] {
  return qa<HTMLInputElement>(kit, 'input[name="cxn-host"]');
}

function allow(kit: ConnectKit): HTMLButtonElement {
  return q<HTMLButtonElement>(kit, '#cxn-allow');
}

function allowBlocked(kit: ConnectKit): boolean {
  return allow(kit).getAttribute('aria-disabled') === 'true';
}

function hostSubs(kit: ConnectKit): Array<[string, string]> {
  return qa(kit, '.cxn-host').map((item): [string, string] => [text(item.querySelector('.cxn-host-name')), text(item.querySelector('.cxn-host-sub'))]);
}

const PRO_ONE = { plan: { label: 'Pro', projectLimit: 10, projectCount: 1 } };

describe('the approval card', () => {
  it('draws the card in the order of the spec on the paper side', async () => {
    const kit = await card();
    const paper = q(kit, '.cxc-paper');
    const order = [
      '.cxc-eyebrow',
      'h1.cxc-title',
      '.cxn-check',
      '.cxn-code-box',
      '.cxn-safety',
      'fieldset.cxn-app',
      'fieldset.cxn-hosts',
      'fieldset.cxn-gets'
    ].map((selector) => paper.querySelector(selector));
    expect(order.every((node) => node !== null)).toBe(true);
    for (let index = 1; index < order.length; index += 1) {
      expect(order[index - 1]!.compareDocumentPosition(order[index]!) & Node.DOCUMENT_POSITION_FOLLOWING, `${index}`).toBeTruthy();
    }
  });

  it('writes the eyebrow, the heading and the page title', async () => {
    const kit = await card();
    expect(text(q(kit, '.cxc-eyebrow'))).toBe('■ agent access request');
    expect(text(q(kit, 'h1')).replace(/^›\s*/, '')).toBe('allow claude code to connect?');
    expect(q(kit, 'h1').tabIndex).toBe(-1);
    expect(kit.harness.root.activeElement).toBe(q(kit, 'h1'));
    expect(document.title).toBe('Allow Claude Code to connect? · Testosaurus');
  });

  it('names the other agents and a request that names none', async () => {
    const other = await card({ client: 'other' });
    expect(text(q(other, 'h1')).replace(/^›\s*/, '')).toBe('allow your coding agent to connect?');
    expect(document.title).toBe('Allow your coding agent to connect? · Testosaurus');
    expect(text(q(other, '.cxn-gets .cxn-legend-name'))).toBe('what your coding agent gets');
    await shutdown();
    const codex = await card({ client: 'codex' });
    expect(text(q(codex, 'h1')).replace(/^›\s*/, '')).toBe('allow codex to connect?');
  });

  it('shows the code the terminal shows and the origin line', async () => {
    const kit = await card();
    expect(text(q(kit, '.cxn-check'))).toBe('Check that your terminal shows this code:');
    expect(text(q(kit, '.cxn-code'))).toBe('BCDF-GHJK');
    expect(text(q(kit, '.cxn-origin'))).toBe(`from dev-laptop · near Bucharest, ${region('RO')} · 2 min ago`);
    expect(Array.from(q(kit, '.cxn-origin')!.querySelectorAll('.cxn-origin-part')).map((part) => part.textContent)).toEqual(['from dev-laptop', `near Bucharest, ${region('RO')}`, '2 min ago']);
  });

  it('leaves out the origin parts the server did not send', async () => {
    const kit = await card({ deviceName: null, requester: { country: null, city: null }, createdAt: new Date().toISOString() });
    expect(text(q(kit, '.cxn-origin'))).toBe('just now');
  });

  it('renders request text as text and never as markup', async () => {
    const hostile = '<img src=x onerror=alert(1)>';
    const kit = await card({ deviceName: hostile, app: { name: hostile, framework: 'vite', domains: ['localhost'] }, requester: { country: 'RO', city: hostile }, projects: [{ ...SHOP, name: hostile }] });
    expect(kit.harness.root.querySelector('img[src="x"]')).toBeNull();
    expect(text(q(kit, '.cxn-origin'))).toContain(hostile);
  });

  it('states what the agent gets, the safety line and nothing about a writable key', async () => {
    const kit = await card();
    expect(text(q(kit, '.cxn-gets .cxn-legend-name'))).toBe('what claude code gets');
    expect(text(q(kit, '.cxn-gets-text'))).toBe("A triage key: it can read issues and reports in all your apps and record fixes. It can't change settings, delete data or spend credit.");
    expect(text(q(kit, '.cxn-safety'))).toBe('Only allow this if you started it yourself, in your own terminal, in the last few minutes. If someone sent you this link, deny it.');
    expect(text(q(kit, '.cxc-paper'))).not.toContain('full-access');
  });

  it('keeps the old card wording out of the new card', async () => {
    const kit = await card();
    const body = text(q(kit, '.cxc-paper'));
    expect(body).not.toContain('choose Deny');
    expect(body).not.toContain('management key');
    expect(body).not.toContain('Management keys');
  });

  it('makes the paper column wide for the card and normal again for code entry', async () => {
    const kit = await card();
    expect(q(kit, '.cxc-canvas').hasAttribute('data-cxn-wide')).toBe(true);
    q(kit, '#cxn-deny').click();
    await settle();
    kit.results.at(-1)!.flow.enterCode();
    expect(q(kit, '.cxc-canvas').hasAttribute('data-cxn-wide')).toBe(false);
  });
});

describe('the app fieldset', () => {
  it('names the fieldset by the sentence of the spec', async () => {
    const kit = await card();
    expect(text(q(kit, 'fieldset.cxn-app legend'))).toContain('Reports and fixes from this app will appear in:');
  });

  it('creates a new app by default with an editable name', async () => {
    const kit = await card();
    expect(checkedRadio(kit)).toBe('create');
    expect(text(q(kit, '.cxn-choice-create'))).toContain('Create a new app named');
    const name = q<HTMLInputElement>(kit, '#cxn-new-name');
    expect(name.value).toBe('my-app');
    expect(name.maxLength).toBe(60);
    expect(name.getAttribute('aria-label')).toBe('New app name');
    typeInto(name, '  Shop front  ');
    allow(kit).click();
    await settle();
    expect(kit.bodies('/api/connect/approve')[0]).toEqual({ code: 'BCDF-GHJK', project: { create: { name: 'Shop front' } }, domains: ['localhost', 'app.example.com'], confirmed_location: false, user_id: 'u1' });
  });

  it('falls back to My app for an empty name', async () => {
    const kit = await card();
    typeInto(q<HTMLInputElement>(kit, '#cxn-new-name'), '   ');
    allow(kit).click();
    await settle();
    expect((kit.bodies('/api/connect/approve')[0] as { project: unknown }).project).toEqual({ create: { name: 'My app' } });
  });

  it('puts the create option last', async () => {
    const kit = await card({ ...PRO_ONE, projects: [SHOP] });
    expect(radios(kit).map((radio) => radio.value)).toEqual(['p-shop', 'create']);
  });

  it('preselects the one app that already allows a requested host and says so', async () => {
    const shop = { ...SHOP, domains: ['shop.example.com', 'app.example.com'] };
    const kit = await card({ ...PRO_ONE, projects: [shop], suggested: { projectId: 'p-shop' } });
    expect(checkedRadio(kit)).toBe('p-shop');
    expect(text(q(kit, '.cxn-choice'))).toBe('shopalready allows app.example.com');
    allow(kit).click();
    await settle();
    expect((kit.bodies('/api/connect/approve')[0] as { project: unknown }).project).toEqual({ id: 'p-shop' });
  });

  it('keeps create for a localhost-only request even when an app allows localhost', async () => {
    const web = { id: 'p-web', name: 'web', domains: ['localhost', '127.0.0.1', 'x.localhost'], match: null };
    const kit = await card({ app: { name: 'my-app', framework: null, domains: ['localhost'] }, ...PRO_ONE, projects: [web] });
    expect(checkedRadio(kit)).toBe('create');
    expect(text(q(kit, 'fieldset.cxn-app'))).not.toContain('already allows');
  });

  it('preselects the app with exactly the requested name when no host matches', async () => {
    const same = { id: 'p-same', name: 'My-App', domains: ['localhost'], match: null };
    const kit = await card({ app: { name: 'my-app', framework: null, domains: ['localhost'] }, plan: { label: 'Pro', projectLimit: 10, projectCount: 2 }, projects: [SHOP, same] });
    expect(checkedRadio(kit)).toBe('p-same');
    expect(text(q(kit, 'fieldset.cxn-app'))).toContain('same name as the app that asked');
  });

  it('preselects none when several apps allow the host and says to choose one', async () => {
    const one = { id: 'p1', name: 'one', domains: ['app.example.com'], match: null };
    const two = { id: 'p2', name: 'two', domains: ['app.example.com', 'x.example.com'], match: null };
    const kit = await card({ app: { name: 'my-app', framework: null, domains: ['app.example.com'] }, plan: { label: 'Pro', projectLimit: 10, projectCount: 2 }, projects: [one, two] });
    expect(checkedRadio(kit)).toBeNull();
    expect(allowBlocked(kit)).toBe(true);
    expect(text(q(kit, '#cxn-reason'))).toBe('Choose one to continue.');
    setChecked(radios(kit).find((radio) => radio.value === 'p2')!, true);
    expect(allowBlocked(kit)).toBe(false);
    expect(text(q(kit, '#cxn-reason'))).toBe('');
    allow(kit).click();
    await settle();
    expect((kit.bodies('/api/connect/approve')[0] as { project: unknown }).project).toEqual({ id: 'p2' });
  });

  it('switches between the create option and an existing app, and focusing the name chooses create', async () => {
    const kit = await card({ ...PRO_ONE, projects: [SHOP] });
    setChecked(radios(kit).find((radio) => radio.value === 'p-shop')!, true);
    allow(kit).click();
    await settle();
    expect((kit.bodies('/api/connect/approve')[0] as { project: unknown }).project).toEqual({ id: 'p-shop' });
  });

  it('chooses create again when the name field is focused', async () => {
    const kit = await card({ ...PRO_ONE, projects: [SHOP] });
    setChecked(radios(kit).find((radio) => radio.value === 'p-shop')!, true);
    q<HTMLInputElement>(kit, '#cxn-new-name').dispatchEvent(new Event('focus'));
    expect(checkedRadio(kit)).toBe('create');
  });

  it('forces the one app of a Free plan with the plan sentence and the pricing link', async () => {
    const kit = await card({ plan: { label: 'Free', projectLimit: 1, projectCount: 1 }, projects: [SHOP], canCreate: false, suggested: { projectId: 'p-shop' } });
    expect(checkedRadio(kit)).toBe('p-shop');
    expect(radios(kit).find((radio) => radio.value === 'create')!.disabled).toBe(true);
    expect(text(q(kit, '.cxn-plan'))).toBe('Your Free plan includes one app, so Claude Code will use “shop” and add the addresses below to it.');
    const link = q<HTMLAnchorElement>(kit, '.cxn-plan-link');
    expect(text(link)).toBe('compare plans ↗');
    expect(link.getAttribute('href')).toBe('/docs/pricing');
    expect(allowBlocked(kit)).toBe(false);
    allow(kit).click();
    await settle();
    expect((kit.bodies('/api/connect/approve')[0] as { project: unknown }).project).toEqual({ id: 'p-shop' });
  });

  it('shows the pricing link only with the Free single-app sentence', async () => {
    expect(has(await card(), '.cxn-plan-link')).toBe(false);
    await shutdown();
    const projects = [SHOP, { id: 'p2', name: 'blog', domains: [], match: null }];
    const kit = await card({ plan: { label: 'Pro', projectLimit: 10, projectCount: 10 }, projects, canCreate: false });
    expect(has(kit, '.cxn-plan-link')).toBe(false);
    expect(has(kit, '.cxn-plan')).toBe(false);
  });

  it('asks to choose when a paid plan is at its limit', async () => {
    const projects = [SHOP, { id: 'p2', name: 'blog', domains: [], match: null }];
    const kit = await card({ plan: { label: 'Pro', projectLimit: 10, projectCount: 10 }, projects, canCreate: false, suggested: { projectId: 'p2' } });
    expect(text(q(kit, 'fieldset.cxn-app .cxn-note'))).toBe("You've reached your plan's limit of 10 apps, so choose one of them.");
    expect(radios(kit).map((radio) => radio.value)).toEqual(['p-shop', 'p2']);
    expect(checkedRadio(kit)).toBeNull();
    expect(allowBlocked(kit)).toBe(true);
  });

  it('blocks Allow without a reason when the limit is reached and nothing is offered', async () => {
    const kit = await card({ plan: { label: 'Free', projectLimit: 1, projectCount: 1 }, projects: [], canCreate: false });
    expect(text(q(kit, 'fieldset.cxn-app .cxn-note'))).toBe("Your plan's app limit is reached and your only app is archived. Unarchive or delete it in app settings, then allow again.");
    expect(allowBlocked(kit)).toBe(true);
    expect(text(q(kit, '#cxn-reason'))).toBe('');
    allow(kit).click();
    await settle();
    expect(kit.bodies('/api/connect/approve')).toEqual([]);
  });
});

describe('the allowed addresses fieldset', () => {
  it('lists the requested hosts ticked with the hint of the spec', async () => {
    const kit = await card();
    expect(hostBoxes(kit).map((box) => [box.value, box.checked])).toEqual([['localhost', true], ['app.example.com', true]]);
    expect(text(q(kit, '.cxn-hosts .cxn-legend-name'))).toBe('allowed addresses');
    expect(text(q(kit, '.cxn-hosts .cxn-hint'))).toBe('Reports are accepted only from these hosts. localhost covers every port.');
  });

  it('labels every address new while a new app is chosen', async () => {
    const kit = await card();
    expect(hostSubs(kit)).toEqual([['localhost', 'new · requested by Claude Code'], ['app.example.com', 'new · requested by Claude Code']]);
  });

  it('names no new or allowed state until an app is chosen', async () => {
    const shop = { ...SHOP, domains: ['app.example.com'] };
    const kit = await card({ ...PRO_ONE, projects: [shop, { id: 'p2', name: 'blog', domains: ['app.example.com'], match: null }] });
    expect(checkedRadio(kit)).toBeNull();
    expect(hostSubs(kit)).toEqual([['localhost', 'requested by Claude Code'], ['app.example.com', 'requested by Claude Code']]);
    setChecked(radios(kit).find((radio) => radio.value === 'p-shop')!, true);
    expect(hostSubs(kit)).toEqual([['localhost', 'new · requested by Claude Code'], ['app.example.com', 'already allowed']]);
  });

  it('labels the addresses the chosen app already allows and follows the chosen app', async () => {
    const shop = { ...SHOP, domains: ['localhost', 'app.example.com', 'other.example.com'] };
    const kit = await card({ ...PRO_ONE, projects: [shop, { id: 'p2', name: 'blog', domains: ['app.example.com'], match: null }] });
    expect(checkedRadio(kit)).toBeNull();
    setChecked(radios(kit).find((radio) => radio.value === 'p-shop')!, true);
    expect(hostSubs(kit)).toEqual([['localhost', 'already allowed · every port'], ['app.example.com', 'already allowed']]);
    setChecked(radios(kit).find((radio) => radio.value === 'p2')!, true);
    expect(hostSubs(kit)).toEqual([['localhost', 'new · requested by Claude Code'], ['app.example.com', 'already allowed']]);
    setChecked(radios(kit).find((radio) => radio.value === 'create')!, true);
    expect(hostSubs(kit)).toEqual([['localhost', 'new · requested by Claude Code'], ['app.example.com', 'new · requested by Claude Code']]);
  });

  it('sends only the ticked addresses', async () => {
    const kit = await card();
    setChecked(hostBoxes(kit)[0], false);
    allow(kit).click();
    await settle();
    expect((kit.bodies('/api/connect/approve')[0] as { domains: string[] }).domains).toEqual(['app.example.com']);
  });

  it('blocks Allow with a reason while no address is ticked on a new app, and not for an app that has some', async () => {
    const kit = await card({ ...PRO_ONE, projects: [SHOP], suggested: { create: 'my-app' } });
    for (const box of hostBoxes(kit)) setChecked(box, false);
    expect(allowBlocked(kit)).toBe(true);
    expect(text(q(kit, '#cxn-reason'))).toBe("Choose at least one address, or the widget can't send reports.");
    setChecked(radios(kit).find((radio) => radio.value === 'p-shop')!, true);
    expect(allowBlocked(kit)).toBe(false);
  });

  it('adds a valid address normalised, ticked and labelled as added by the person', async () => {
    const kit = await card();
    typeInto(q<HTMLInputElement>(kit, '#cxn-add'), 'https://Shop.Example.com/checkout');
    q(kit, '#cxn-add-button').click();
    expect(hostBoxes(kit).map((box) => [box.value, box.checked])).toContainEqual(['shop.example.com', true]);
    expect(hostSubs(kit).at(-1)).toEqual(['shop.example.com', 'new · added by you']);
    expect(q<HTMLInputElement>(kit, '#cxn-add').value).toBe('');
    expect(kit.harness.root.activeElement).toBe(q(kit, '#cxn-add'));
    allow(kit).click();
    await settle();
    expect((kit.bodies('/api/connect/approve')[0] as { domains: string[] }).domains).toEqual(['localhost', 'app.example.com', 'shop.example.com']);
  });

  it('adds an address with Enter in its field and never submits the card', async () => {
    const kit = await card();
    typeInto(q<HTMLInputElement>(kit, '#cxn-add'), 'extra.example.com');
    const event = press(q(kit, '#cxn-add'), 'Enter');
    await settle();
    expect(event.defaultPrevented).toBe(true);
    expect(hostBoxes(kit).map((box) => box.value)).toContain('extra.example.com');
    expect(kit.bodies('/api/connect/approve')).toEqual([]);
  });

  it('rejects wildcards, ports and paths with the inline error and keeps the list', async () => {
    const kit = await card();
    for (const bad of ['*', '*.vercel.app', 'exa mple.com', 'ftp://example.com']) {
      typeInto(q<HTMLInputElement>(kit, '#cxn-add'), bad);
      q(kit, '#cxn-add-button').click();
      expect(text(q(kit, '#cxn-add-error'))).toBe('Hosts only, no port or path, no wildcards: app.example.com, localhost');
      expect(hostBoxes(kit)).toHaveLength(2);
    }
  });

  it('ticks a listed address again instead of duplicating it', async () => {
    const kit = await card();
    setChecked(hostBoxes(kit)[0], false);
    typeInto(q<HTMLInputElement>(kit, '#cxn-add'), 'LOCALHOST');
    q(kit, '#cxn-add-button').click();
    expect(hostBoxes(kit)).toHaveLength(2);
    expect(hostBoxes(kit)[0].checked).toBe(true);
  });

  it('stops at ten addresses per request', async () => {
    const kit = await card();
    for (let index = 0; index < 8; index += 1) {
      typeInto(q<HTMLInputElement>(kit, '#cxn-add'), `h${index}.example.com`);
      q(kit, '#cxn-add-button').click();
    }
    expect(hostBoxes(kit)).toHaveLength(10);
    typeInto(q<HTMLInputElement>(kit, '#cxn-add'), 'one-more.example.com');
    q(kit, '#cxn-add-button').click();
    expect(hostBoxes(kit)).toHaveLength(10);
    expect(text(q(kit, '#cxn-add-error'))).toBe('You can add up to 10 addresses at once.');
  });

  it('blocks Allow when the merge would pass twenty addresses', async () => {
    const full = Array.from({ length: 20 }, (_, index) => `full${index}.example.com`);
    const kit = await card({ ...PRO_ONE, projects: [{ id: 'p-shop', name: 'shop', domains: full, match: null }], suggested: { projectId: 'p-shop' } });
    setChecked(radios(kit).find((radio) => radio.value === 'p-shop')!, true);
    expect(allowBlocked(kit)).toBe(true);
    expect(text(q(kit, '#cxn-reason'))).toBe('“shop” already has 20 allowed addresses, the maximum. Remove one in app settings → install & domains, then allow again.');
    for (const box of hostBoxes(kit)) setChecked(box, false);
    expect(allowBlocked(kit)).toBe(false);
  });
});

describe('the remote warning', () => {
  const remote = { requester: { country: 'DE', city: 'Berlin' }, viewer: { country: 'RO', city: 'Bucharest' } };

  it('shows the box when the countries differ and keeps Allow blocked until it is ticked', async () => {
    const kit = await card(remote);
    expect(text(q(kit, '#cxn-warning'))).toContain(`This request came from ${region('DE')}, but you are in ${region('RO')}. That can be normal if your agent runs on a remote or cloud machine. Only allow this if you started it yourself, in your own terminal, in the last few minutes. If someone sent you this link, deny it.`);
    expect(qa(kit, '.cxn-safety, #cxn-warning')).toHaveLength(1);
    expect(q(kit, '#cxn-confirm').getAttribute('aria-describedby')).toBe('cxn-safety-text');
    expect(text(q(kit, '#cxn-safety-text'))).toContain('This request came from');
    expect(q(kit, '#cxn-warning').classList.contains('cxn-safety')).toBe(true);
    expect(q(kit, '.cxn-code-box').nextElementSibling).toBe(q(kit, '#cxn-warning'));
    expect(text(q(kit, '#cxn-warning'))).toContain('I started this request myself');
    expect(q(kit, '#cxn-warning').getAttribute('role')).toBe('group');
    expect(allowBlocked(kit)).toBe(true);
    expect(text(q(kit, '#cxn-reason'))).toBe('Tick “I started this request myself” to continue.');
    setChecked(q<HTMLInputElement>(kit, '#cxn-confirm'), true);
    expect(allowBlocked(kit)).toBe(false);
    expect(text(q(kit, '#cxn-reason'))).toBe('');
    setChecked(q<HTMLInputElement>(kit, '#cxn-confirm'), false);
    expect(allowBlocked(kit)).toBe(true);
    setChecked(q<HTMLInputElement>(kit, '#cxn-confirm'), true);
    allow(kit).click();
    await settle();
    expect((kit.bodies('/api/connect/approve')[0] as { confirmed_location: boolean }).confirmed_location).toBe(true);
  });

  it('says the Tor network instead of the raw code', async () => {
    const kit = await card({ requester: { country: 'T1', city: null } });
    expect(text(q(kit, '#cxn-warning'))).toContain(`This request came from the Tor network, but you are in ${region('RO')}.`);
    expect(text(q(kit, '.cxc-paper'))).not.toContain('T1');
  });

  it('shows no box when a country is unknown or both match', async () => {
    const kit = await card({ requester: { country: null, city: null } });
    expect(has(kit, '#cxn-warning')).toBe(false);
    expect(allowBlocked(kit)).toBe(false);
  });

  it('shows the box focused when the server asks for a confirmation the page did not expect and keeps the choices', async () => {
    const kit = await card({ ...PRO_ONE, projects: [SHOP] }, { approve: fail(409, { error: 'confirm_location' }) });
    setChecked(radios(kit).find((radio) => radio.value === 'p-shop')!, true);
    typeInto(q<HTMLInputElement>(kit, '#cxn-add'), 'extra.example.com');
    q(kit, '#cxn-add-button').click();
    allow(kit).click();
    await settle();
    expect(has(kit, '#cxn-warning')).toBe(true);
    expect(text(q(kit, '#cxn-warning'))).toContain('This request seems to come from a different place than your browser.');
    expect(kit.harness.root.activeElement).toBe(q(kit, '#cxn-confirm'));
    expect(allowBlocked(kit)).toBe(true);
    expect(checkedRadio(kit)).toBe('p-shop');
    expect(hostBoxes(kit).map((box) => box.value)).toContain('extra.example.com');
    kit.routes.approve = ok(APPROVED);
    setChecked(q<HTMLInputElement>(kit, '#cxn-confirm'), true);
    allow(kit).click();
    await settle();
    expect(kit.bodies('/api/connect/approve')).toHaveLength(2);
    expect((kit.bodies('/api/connect/approve')[1] as { confirmed_location: boolean }).confirmed_location).toBe(true);
  });
});

describe('the sticky action bar', () => {
  it('sits in the foot of the canvas and holds the account, deny and Allow in that order', async () => {
    const kit = await card();
    const foot = q(kit, '.cxc-foot');
    expect(foot.hasAttribute('data-sticky')).toBe(true);
    expect(foot.contains(q(kit, '.cxn-bar'))).toBe(true);
    expect(text(q(kit, '#cxn-account'))).toBe('allowing as dev@example.com');
    const order = Array.from(foot.querySelectorAll('#cxn-account, #cxn-deny, #cxn-allow')).map((node) => node.id);
    expect(order).toEqual(['cxn-account', 'cxn-deny', 'cxn-allow']);
    expect(text(q(kit, '#cxn-deny'))).toBe('deny');
    expect(text(q(kit, '#cxn-allow'))).toBe('Allow⏎');
    expect(q(kit, '#cxn-allow').className).toContain('ui-btn-primary');
    expect(q(kit, '#cxn-deny').className).toContain('ui-btn-secondary');
    expect(q(kit, '#cxn-deny').getAttribute('aria-keyshortcuts')).toBeNull();
  });

  it('keeps the disabled reason and the errors inside the bar', async () => {
    const kit = await card({}, { approve: fail(500, { error: 'server_error' }) });
    expect(q(kit, '.cxn-bar').contains(q(kit, '#cxn-reason'))).toBe(true);
    allow(kit).click();
    await settle();
    const alert = q(kit, '.cxn-bar .cxn-bar-alert');
    expect(alert.getAttribute('role')).toBe('alert');
    expect(text(alert)).toBe("Couldn't allow the request. Try again.");
  });

  it('uses the full email of the account it will connect', async () => {
    const kit = await card({}, { fixture: { email: 'someone.long.address@example.com' } });
    expect(text(q(kit, '#cxn-account'))).toBe('allowing as someone.long.address@example.com');
  });
});

describe('allow and deny', () => {
  it('sends the code, the app, the addresses and the account the page showed, then hands over the approved state', async () => {
    const kit = await card({}, { fixture: { userId: 'user-42', email: 'dev@example.com' } });
    allow(kit).click();
    await settle();
    expect(kit.bodies('/api/connect/approve')).toEqual([{ code: 'BCDF-GHJK', project: { create: { name: 'my-app' } }, domains: ['localhost', 'app.example.com'], confirmed_location: false, user_id: 'user-42' }]);
    const state = kit.results.at(-1)!.state;
    expect(state).toMatchObject({ kind: 'approved', requestId: 'r1', code: 'BCDF-GHJK', client: 'claude-code', project: { id: 'p1', name: 'my-app' }, domains: ['localhost', 'app.example.com'], approvedHere: true });
    expect(Number.isFinite(Date.parse((state as { approvedAt: string }).approvedAt))).toBe(true);
    expect(has(kit, '.cxn-bar')).toBe(false);
    expect(has(kit, '#cxn-card')).toBe(false);
  });

  it('passes the expiry of the lookup on', async () => {
    const lookup = pending({ expiresAt: '2026-10-20T12:13:00.000Z' });
    const kit = await bootConnect({ lookup: ok(lookup) });
    allow(kit).click();
    await settle();
    expect((kit.results.at(-1)!.state as { expiresAt: string | null }).expiresAt).toBe('2026-10-20T12:13:00.000Z');
  });

  it('denies with the code and the account and hands over the denied state', async () => {
    const kit = await card({}, { fixture: { userId: 'user-42' } });
    q(kit, '#cxn-deny').click();
    await settle();
    expect(kit.bodies('/api/connect/deny')).toEqual([{ code: 'BCDF-GHJK', user_id: 'user-42' }]);
    expect(kit.results.at(-1)!.state).toEqual({ kind: 'denied', client: 'claude-code' });
    expect(has(kit, '.cxn-bar')).toBe(false);
  });

  it('does not clear the stored request itself: the result states own that', async () => {
    const kit = await card();
    q(kit, '#cxn-deny').click();
    await settle();
    expect(readConnectRequest()?.code).toBe('BCDFGHJK');
  });

  it('sends one approve request for a double click and blocks deny while it is in flight', async () => {
    const kit = await card({}, { boot: {} });
    kit.fixture.hold = ['/api/connect/approve'];
    allow(kit).click();
    await settle();
    expect(allow(kit).getAttribute('aria-busy')).toBe('true');
    expect(q(kit, '#cxn-deny').getAttribute('aria-disabled')).toBe('true');
    allow(kit).click();
    q(kit, '#cxn-deny').click();
    press(window, 'Enter');
    await settle();
    expect(kit.bodies('/api/connect/approve')).toHaveLength(1);
    expect(kit.bodies('/api/connect/deny')).toEqual([]);
    kit.fixture.held[0].answer(200, APPROVED);
    await settle();
    expect(kit.results.at(-1)!.state.kind).toBe('approved');
  });

  it('blocks allow while a deny is in flight', async () => {
    const kit = await card();
    kit.fixture.hold = ['/api/connect/deny'];
    q(kit, '#cxn-deny').click();
    await settle();
    expect(allowBlocked(kit)).toBe(true);
    allow(kit).click();
    await settle();
    expect(kit.bodies('/api/connect/approve')).toEqual([]);
    kit.fixture.held[0].answer(200, { status: 'denied' });
    await settle();
    expect(kit.results.at(-1)!.state.kind).toBe('denied');
  });
});

describe('the card never sends a choice it blocks', () => {
  it('sends nothing when the form is submitted while Allow is blocked', async () => {
    const one = { id: 'p1', name: 'one', domains: ['app.example.com'], match: null };
    const two = { id: 'p2', name: 'two', domains: ['app.example.com'], match: null };
    const kit = await card({ app: { name: 'my-app', framework: null, domains: ['app.example.com'] }, plan: { label: 'Pro', projectLimit: 10, projectCount: 2 }, projects: [one, two] });
    expect(allowBlocked(kit)).toBe(true);
    q<HTMLFormElement>(kit, '#cxn-card').requestSubmit();
    await settle();
    expect(kit.bodies('/api/connect/approve')).toEqual([]);
    expect(allow(kit).hasAttribute('aria-busy')).toBe(false);
  });
});

describe('allow failures', () => {
  it.each([
    [422, { error: 'invalid_domain', domain: 'bad host' }, '“bad host” is not a valid host. Hosts only, no port or path, no wildcards.'],
    [422, { error: 'too_many_domains' }, 'An app can list at most 20 allowed addresses. Untick some, or remove one in app settings → install & domains, then allow again.'],
    [422, { error: 'domains_required' }, "Choose at least one address, or the widget can't send reports."],
    [429, { error: 'rate_limited' }, 'Too many attempts. Try again in a minute.'],
    [500, { error: 'server_error' }, "Couldn't allow the request. Try again."]
  ])('shows a %s answer in the bar and lets the person try again', async (status, body, message) => {
    const kit = await card({}, { approve: fail(status, body) });
    allow(kit).click();
    await settle();
    expect(text(q(kit, '.cxn-bar-alert'))).toBe(message);
    expect(allowBlocked(kit)).toBe(false);
    expect(allow(kit).hasAttribute('aria-busy')).toBe(false);
    expect(q(kit, '#cxn-deny').hasAttribute('aria-disabled')).toBe(false);
    expect(kit.results).toEqual([]);
    kit.routes.approve = ok(APPROVED);
    allow(kit).click();
    await settle();
    expect(kit.results.at(-1)!.state.kind).toBe('approved');
    expect(kit.bodies('/api/connect/approve')).toHaveLength(2);
  });

  it('hands over the member state when the server says only the owner may connect', async () => {
    const kit = await card({}, { approve: fail(403, { error: 'owner_required', ownerEmail: 'owner@example.com' }) });
    allow(kit).click();
    await settle();
    expect(kit.results.at(-1)!.state).toEqual({ kind: 'member' });
  });

  it('restarts the boot when the account changed under the page', async () => {
    const kit = await card({}, { approve: fail(409, { error: 'account_changed' }) });
    const before = kit.fixture.requests.filter((request) => request.url.includes('/api/auth/get-session')).length;
    allow(kit).click();
    await settle();
    expect(kit.fixture.requests.filter((request) => request.url.includes('/api/auth/get-session')).length).toBe(before + 1);
    expect(kit.results).toEqual([]);
  });

  it('restarts the boot on a 401', async () => {
    const fixture = createFixture();
    const kit = await card({}, {
      existing: fixture,
      approve: () => {
        fixture.signedIn = false;
        return fail(401, { error: 'unauthorized' });
      }
    });
    allow(kit).click();
    await settle();
    expect(has(kit, '#cxn-card')).toBe(false);
    expect(kit.results).toEqual([]);
  });

  it.each([
    [403, { error: 'project_limit' }, "Your plan's app limit was reached. Choose an existing app."],
    [409, { error: 'project_changed' }, "That app's allowed addresses changed while you were deciding. Check them and allow again."],
    [404, { error: 'project_not_found' }, 'That app is no longer available. Choose another.'],
    [422, { error: 'project_archived' }, 'That app is no longer available. Choose another.']
  ])('looks the request up again for a %s answer and says why', async (status, body, notice) => {
    const kit = await card({}, { approve: fail(status, body) });
    allow(kit).click();
    await settle();
    expect(text(q(kit, '.cxc-note[role="status"]'))).toBe(notice);
    expect(has(kit, '#cxn-card')).toBe(true);
    expect(kit.bodies('/api/connect/lookup')).toHaveLength(2);
  });

  it('shows a deny failure in the bar', async () => {
    const kit = await card({}, { deny: fail(429, { error: 'rate_limited' }) });
    q(kit, '#cxn-deny').click();
    await settle();
    expect(text(q(kit, '.cxn-bar-alert'))).toBe('Too many attempts. Try again in a minute.');
    expect(q(kit, '#cxn-deny').hasAttribute('aria-disabled')).toBe(false);
    expect(allowBlocked(kit)).toBe(false);
  });

  it('shows a generic deny failure and renders the stored state when the request is no longer pending', async () => {
    const kit = await card({}, { deny: fail(500, { error: 'server_error' }) });
    q(kit, '#cxn-deny').click();
    await settle();
    expect(text(q(kit, '.cxn-bar-alert'))).toBe("Couldn't deny the request. Try again.");
    let lookups = 0;
    kit.routes.lookup = () => ok(lookups++ === 0 ? { status: 'denied' } : pending());
    kit.routes.deny = fail(409, { error: 'not_pending', status: 'denied' });
    q(kit, '#cxn-deny').click();
    await settle();
    expect(kit.results.at(-1)!.state.kind).toBe('denied');
  });

  it('shows code entry with the unknown-code error when the request is gone on approve and on deny', async () => {
    const gone = fail(404, { error: 'not_found' });
    const approving = await card({}, { approve: gone });
    approving.routes.lookup = gone;
    allow(approving).click();
    await settle();
    expect(text(q(approving, '#cxn-code-input-error'))).toContain('No request has that code.');
    expect(has(approving, '#cxn-card')).toBe(false);
    await shutdown();
    const denying = await card({}, { deny: gone });
    denying.routes.lookup = gone;
    q(denying, '#cxn-deny').click();
    await settle();
    expect(text(q(denying, '#cxn-code-input-error'))).toContain('No request has that code.');
  });

  it('keeps the error type honest: a ConnectApiError carries its code', () => {
    expect(new ConnectApiError(409, 'confirm_location', {}).code).toBe('confirm_location');
  });
});

describe('keys', () => {
  it('has no shortcut on deny: Escape does nothing anywhere', async () => {
    const kit = await card();
    press(window, 'Escape');
    press(q(kit, 'h1'), 'Escape');
    press(q(kit, '#cxn-deny'), 'Escape');
    press(q(kit, '#cxn-add'), 'Escape');
    await settle();
    expect(kit.bodies('/api/connect/deny')).toEqual([]);
    expect(has(kit, '#cxn-card')).toBe(true);
  });

  it('ignores an Enter pressed right after the card appears and accepts one after a moment', async () => {
    const kit = await card();
    q(kit, 'h1').focus();
    const early = press(q(kit, 'h1'), 'Enter');
    await settle();
    expect(early.defaultPrevented).toBe(false);
    expect(kit.bodies('/api/connect/approve')).toEqual([]);
    armEnter();
    press(q(kit, 'h1'), 'Enter');
    await settle();
    expect(kit.bodies('/api/connect/approve')).toHaveLength(1);
  });

  it('submits with Enter when focus is not in a field', async () => {
    const kit = await card();
    armEnter();
    q(kit, 'h1').focus();
    const event = press(q(kit, 'h1'), 'Enter');
    await settle();
    expect(event.defaultPrevented).toBe(true);
    expect(kit.bodies('/api/connect/approve')).toHaveLength(1);
  });

  it('does not submit with Enter in a field, on a button or a link', async () => {
    const kit = await card();
    for (const selector of ['#cxn-add', '#cxn-new-name', '#cxn-deny', '#cxn-switch', '#cxn-add-button', 'input[name="cxn-host"]', 'input[name="cxn-app"]']) {
      const event = press(q(kit, selector), 'Enter');
      if (selector === '#cxn-add' || selector === '#cxn-new-name') expect(event.defaultPrevented, selector).toBe(true);
    }
    await settle();
    expect(kit.bodies('/api/connect/approve')).toEqual([]);
    expect(kit.bodies('/api/connect/deny')).toEqual([]);
  });

  it('ignores a held key, a modified Enter and an Enter while Allow is blocked', async () => {
    const kit = await card({ requester: { country: 'DE', city: null } });
    armEnter();
    press(q(kit, 'h1'), 'Enter');
    await settle();
    expect(kit.bodies('/api/connect/approve')).toEqual([]);
    setChecked(q<HTMLInputElement>(kit, '#cxn-confirm'), true);
    press(q(kit, 'h1'), 'Enter', { repeat: true });
    press(q(kit, 'h1'), 'Enter', { ctrlKey: true });
    press(q(kit, 'h1'), 'Enter', { metaKey: true });
    press(q(kit, 'h1'), 'Enter', { shiftKey: true });
    await settle();
    expect(kit.bodies('/api/connect/approve')).toEqual([]);
    press(q(kit, 'h1'), 'Enter');
    await settle();
    expect(kit.bodies('/api/connect/approve')).toHaveLength(1);
  });

  it('stops listening for Enter when the card is replaced', async () => {
    const kit = await card();
    armEnter();
    q(kit, '#cxn-deny').click();
    await settle();
    press(window, 'Enter');
    await settle();
    expect(kit.bodies('/api/connect/approve')).toEqual([]);
  });
});

describe('the switch account link', () => {
  it('says whose account it is and comes after the heading and the app fieldset in tab order', async () => {
    const kit = await card();
    expect(text(q(kit, '.cxc-switch'))).toBe('not dev@example.com? switch account');
    const link = q(kit, '#cxn-switch');
    expect(link.tagName).toBe('BUTTON');
    const heading = q(kit, 'h1');
    const controls = qa(kit, 'input, button, a');
    const firstControl = q(kit, 'input[name="cxn-app"]');
    expect(heading.compareDocumentPosition(firstControl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(controls.indexOf(link)).toBeGreaterThan(controls.indexOf(firstControl));
    expect(controls.indexOf(link)).toBeLessThan(controls.indexOf(q(kit, '#cxn-deny')));
    expect(link.getAttribute('tabindex')).toBeNull();
  });

  it('signs out, keeps the stored code and restarts', async () => {
    const kit = await card();
    q(kit, '#cxn-switch').click();
    await settle();
    expect(kit.fixture.requests.some((request) => request.url === '/api/auth/sign-out' && request.method === 'POST')).toBe(true);
    expect(readConnectRequest()?.code).toBe('BCDFGHJK');
    expect(has(kit, '#cxn-card')).toBe(false);
    expect(kit.fixture.signedIn).toBe(false);
  });

  it('shows a note and stays put when signing out fails', async () => {
    const kit = await card();
    const original = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/api/auth/sign-out')) return Promise.reject(new TypeError('offline'));
      return original(input, init);
    });
    q(kit, '#cxn-switch').click();
    await settle();
    expect(text(q(kit, '.cxc-note[role="alert"]'))).toBe("Couldn't reach Testosaurus. Check your connection and try again.");
    expect(q<HTMLButtonElement>(kit, '#cxn-switch').disabled).toBe(false);
    expect(has(kit, '#cxn-card')).toBe(true);
  });
});

describe('the ink lines of this request', () => {
  const OPENED_AT = '2026-10-20T12:00:09.000Z';
  const CREATED_AT = '2026-10-20T12:00:08.000Z';

  function lines(kit: ConnectKit): Array<{ glyph: string; text: string; time: string | null; live: boolean; elapsed: boolean }> {
    return qa(kit, '.cxc-line').map((line) => ({
      glyph: text(line.querySelector('.cxc-glyph')),
      text: text(line.querySelector('.cxc-text')),
      time: line.querySelector('.cxc-time') ? text(line.querySelector('.cxc-time')) : null,
      live: line.querySelector('.cxc-testo') !== null,
      elapsed: line.querySelector('.cxc-elapsed') !== null
    }));
  }

  it('shows the request, the page opening and the wait with recorded times', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(OPENED_AT));
    const kit = await card({ createdAt: CREATED_AT });
    expect(lines(kit)).toEqual([
      { glyph: '●', text: 'request BCDF-GHJK from claude-code', time: clockSeconds(CREATED_AT), live: false, elapsed: false },
      { glyph: '●', text: 'approval page opened in this browser', time: clockSeconds(OPENED_AT), live: false, elapsed: false },
      { glyph: '…', text: 'waiting for approval: BCDF-GHJK', time: null, live: true, elapsed: true }
    ]);
    expect(text(q(kit, '.cxc-term-title'))).toBe('~/your-app — claude');
    expect(text(q(kit, '.cxc-term-eyebrow'))).toBe('live · this request');
  });

  it('keeps the first time the page opened across a re-render and a reload in the same tab', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(OPENED_AT));
    let lookups = 0;
    const kit = await bootConnect({
      lookup: () => ok(pending({ createdAt: CREATED_AT, ...(lookups++ === 0 ? {} : { plan: { label: 'Pro', projectLimit: 10, projectCount: 1 }, projects: [SHOP] }) })),
      approve: fail(403, { error: 'project_limit' })
    });
    expect(sessionStorage.getItem('testosaurus.connectOpened.BCDFGHJK')).toBe(OPENED_AT);
    vi.setSystemTime(new Date('2026-10-20T12:05:00.000Z'));
    allow(kit).click();
    await settle();
    expect(lines(kit)[1]).toMatchObject({ text: 'approval page opened in this browser', time: clockSeconds(OPENED_AT) });
    await shutdown();
    const stored = sessionStorage.getItem('testosaurus.connectOpened.BCDFGHJK');
    expect(stored).toBe(OPENED_AT);
    vi.setSystemTime(new Date('2026-10-20T12:09:00.000Z'));
    const again = await bootConnect({
      lookup: ok(pending({ createdAt: CREATED_AT })),
      boot: { session: { 'testosaurus.connectOpened.BCDFGHJK': OPENED_AT } }
    });
    expect(lines(again)[1]).toMatchObject({ text: 'approval page opened in this browser', time: clockSeconds(OPENED_AT) });
  });

  it('keeps the time in memory when the storage fails', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(OPENED_AT));
    let lookups = 0;
    const kit = await bootConnect({
      lookup: () => ok(pending({ createdAt: CREATED_AT, ...(lookups++ === 0 ? {} : { plan: { label: 'Pro', projectLimit: 10, projectCount: 1 }, projects: [SHOP] }) })),
      approve: fail(403, { error: 'project_limit' }),
      prepare: () => {
        const real = Storage.prototype;
        vi.spyOn(real, 'getItem').mockImplementation(function (this: Storage, key: string) {
          if (key.startsWith('testosaurus.connectOpened.')) throw new Error('blocked');
          return Object.getPrototypeOf(real).getItem?.call(this, key) ?? null;
        });
      }
    });
    expect(lines(kit)[1].time).toBe(clockSeconds(OPENED_AT));
    vi.setSystemTime(new Date('2026-10-20T12:05:00.000Z'));
    allow(kit).click();
    await settle();
    expect(lines(kit)[1].time).toBe(clockSeconds(OPENED_AT));
  });

  it('leaves out the request slug for an unknown agent and the page-open line it never recorded', async () => {
    const kit = await bootConnect({ lookup: ok({ status: 'consumed', requestId: 'r1', project: null, createdAt: CREATED_AT }), search: '?ui=console&connect=BCDFGHJK' });
    expect(lines(kit)).toEqual([{ glyph: '●', text: 'request BCDF-GHJK', time: clockSeconds(CREATED_AT), live: false, elapsed: false }]);
  });

  it('shows no request line for a settled lookup that sends no creation time', async () => {
    const kit = await bootConnect({ lookup: ok({ status: 'approved', requestId: 'r1', project: null }) });
    expect(lines(kit)).toEqual([]);
  });

  it('removes the waiting line when a result state takes over and keeps the first two lines', async () => {
    const kit = await card({ createdAt: CREATED_AT });
    expect(lines(kit)).toHaveLength(3);
    allow(kit).click();
    await settle();
    expect(lines(kit).map((line) => line.text)).toEqual(['request BCDF-GHJK from claude-code', 'approval page opened in this browser']);
  });

  it('writes the opened line the first time only', async () => {
    const kit = await card();
    expect(sessionStorage.getItem('testosaurus.connectOpened.BCDFGHJK')).not.toBeNull();
    const first = sessionStorage.getItem('testosaurus.connectOpened.BCDFGHJK');
    kit.routes.approve = fail(409, { error: 'not_pending' });
    allow(kit).click();
    await settle();
    expect(sessionStorage.getItem('testosaurus.connectOpened.BCDFGHJK')).toBe(first);
  });
});

describe('the age of the request', () => {
  it('moves from just now to minutes while the card stays open', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-10-20T12:00:00.000Z'));
    const kit = await card({ createdAt: '2026-10-20T11:59:50.000Z', deviceName: null, requester: { country: null, city: null } });
    expect(text(q(kit, '.cxn-origin'))).toBe('just now');
    vi.setSystemTime(new Date('2026-10-20T12:03:00.000Z'));
    vi.advanceTimersByTime(30_000);
    expect(text(q(kit, '.cxn-origin'))).toBe('3 min ago');
  });

  it('stops updating when the card is replaced', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    const clear = vi.spyOn(globalThis, 'clearInterval');
    const kit = await card();
    q(kit, '#cxn-deny').click();
    await settle();
    expect(clear).toHaveBeenCalled();
  });
});
