// @vitest-environment happy-dom
import { beforeAll, describe, expect, it } from 'vitest';
import { installSnippet } from '@testosaurus/shared';
import type { Project } from './api';
import { createFixture, installFetch } from './console-test-kit';
import type { FixtureReply, FixtureRequest } from './console-test-kit';

const project: Project = { id: 'p1', name: 'Console', created_at: '2026-09-13', domains: 'app.example.com', turnstile_source: 'auto', notify_new: false, notify_high_severity: false, notify_failed_distill: false, first_submission_at: null, first_insight_at: null };

let install: typeof import('./installation');

beforeAll(async () => {
  document.body.append(Object.assign(document.createElement('div'), { id: 'root' }));
  install = await import('./installation');
});

describe('explainRejection copy', () => {
  it('points an unknown host at allowed addresses in the console install page', () => {
    expect(install.explainRejection('domain_mismatch', 'staging.example.com')).toEqual({
      reason: 'staging.example.com is not an allowed address.',
      fix: 'Add staging.example.com under Allowed addresses in settings → install & domains, then send another report. If you do not recognise this host, you can ignore the attempt.'
    });
  });

  it('asks for the host of the page when the host is unknown', () => {
    expect(install.explainRejection('cors_origin', null)).toEqual({
      reason: 'the page host is not an allowed address.',
      fix: 'Add the host of the page that sends reports under Allowed addresses in settings → install & domains, then send another report.'
    });
  });

  it.each([
    ['verification_failed', 'Reload the page and send again. If it keeps failing, retry bot protection in settings → install & domains.'],
    ['invalid_payload', 'Copy the current snippet from settings → install & domains and send again.'],
    ['balance_exhausted', 'Open settings → billing & usage to see your allowance.']
  ])('names the console page in the fix for %s', (code, fix) => {
    expect(install.explainRejection(code, 'app.example.com').fix).toBe(fix);
  });

  it('names no classic place in any fix', () => {
    const codes = ['domain_mismatch', 'cors_origin', 'verification_required', 'verification_failed', 'honeypot', 'link_only', 'invalid_payload', 'too_large', 'rate_limited', 'daily_limit', 'balance_exhausted', 'not_found', 'something_else'];
    for (const code of codes) {
      for (const host of ['app.example.com', null]) {
        const { reason, fix } = install.explainRejection(code, host);
        expect(fix, code).not.toMatch(/App settings|Allowed domains|Install step|Open Usage/);
        expect(reason, code).not.toMatch(/Allowed domains/);
      }
    }
  });
});

describe('explainRejection codes', () => {
  it('treats a blocked preflight like a domain mismatch', () => {
    const mismatch = install.explainRejection('domain_mismatch', 'staging.example.com');
    expect(install.explainRejection('cors_origin', 'staging.example.com')).toEqual(mismatch);
    expect(mismatch.fix).toContain('Add staging.example.com under Allowed addresses');
  });

  it('explains other rejection codes in plain words', () => {
    for (const [code, expected] of [['verification_failed', 'bot-protection check was refused'], ['link_only', 'only a link'], ['rate_limited', 'too many reports'], ['honeypot', 'spam-trap']] as const) {
      expect(install.explainRejection(code, 'app.example.com').reason).toContain(expected);
    }
  });

  it('sends a missing bot-protection check to the challenge frame the page must allow', () => {
    const { fix } = install.explainRejection('verification_required', 'app.example.com');
    expect(fix).toContain(`frame-src ${location.origin}`);
    expect(fix).not.toContain('challenges.cloudflare.com');
  });

  it('keeps the host text as it came so the screen can set it as plain text', () => {
    const { reason } = install.explainRejection('domain_mismatch', '<img src=x onerror=alert(1)>');
    expect(reason).toBe('<img src=x onerror=alert(1)> is not an allowed address.');
  });

  it('falls back to the server code for an unknown rejection', () => {
    expect(install.explainRejection('teapot', null)).toEqual({ reason: 'the server answered teapot.', fix: 'Send another report; if it keeps failing, contact support.' });
  });
});

describe('snippets', () => {
  const version = { url: '/testosaurus.js?v=abc123' };

  it('offers no npm snippet while the package is unpublished', () => {
    expect(install.NPM_SDK_PUBLISHED).toBe(false);
    expect(Object.keys(install.snippets('existing-token', version))).toEqual(['script', 'agent', 'values']);
  });

  it('keeps the deferred, versioned script tag in the script snippet', () => {
    const { script } = install.snippets('existing-token', version);
    expect(script).toContain('window.Testosaurus = window.Testosaurus || { q: [] }');
    expect(script).toContain(`<script defer src="${location.origin}/testosaurus.js?v=abc123"></script>`);
    expect(script.indexOf('{ q: [] }')).toBeLessThan(script.indexOf('<script defer'));
  });

  it('shows the same script snippet that the shared helper hands to coding agents', () => {
    const { script } = install.snippets('existing-token', version);
    expect(script).toBe(installSnippet(location.origin, `${location.origin}/testosaurus.js?v=abc123`, 'existing-token'));
  });

  it('tells coding agents to use the hosted versioned script instead of installing the npm package', () => {
    const { agent } = install.snippets('existing-token', version);
    expect(agent).toContain('Integrate the Testosaurus feedback widget into this app.');
    expect(agent).toContain(`<script defer src="${location.origin}/testosaurus.js?v=abc123"></script>`);
    expect(agent).toContain('{ q: [] }');
    expect(agent).not.toContain('install testosaurus-sdk');
    expect(agent).not.toContain('npm');
  });

  it('gives coding agents the whole Content Security Policy list, not only script-src and frame-src', () => {
    const { agent } = install.snippets('existing-token', version);
    for (const directive of [`script-src ${location.origin}`, `connect-src ${location.origin}`, `frame-src ${location.origin}`, "style-src 'unsafe-inline'", 'img-src data:', 'nonce or hash', 'trusted-types testosaurus html2canvas-pro']) {
      expect(agent, directive).toContain(directive);
    }
  });

  it('puts the public app token in the values block', () => {
    expect(install.snippets('existing-token', version).values).toBe(`endpoint: ${location.origin}\napiKey: existing-token`);
  });

  it('calls the app token a public app token, not a private access key', () => {
    const agent = install.snippets('tok', { url: '/testosaurus.js' }).agent;
    expect(agent).toContain('not a private access key');
    expect(agent).not.toMatch(/management key/i);
  });

  it('tells the agent where to add the host when no domain is configured', () => {
    const agent = install.snippets('tok', { url: '/testosaurus.js' }).agent;
    expect(agent).toContain('none — add the app host under Allowed addresses in settings → install & domains before testing');
    expect(agent).not.toMatch(/App settings|Installation before/);
  });

  it('lists the configured domains', () => {
    expect(install.snippets('tok', { url: '/testosaurus.js' }, 'app.example.com').agent).toContain('Configured domains: app.example.com');
  });
});

describe('botProtectionReady', () => {
  it('reports bot protection readiness from the sitekey or a bring-your-own widget', () => {
    expect(install.botProtectionReady(project)).toBe(false);
    expect(install.botProtectionReady({ ...project, turnstile_sitekey: '0x4AAAAAAAPLATFORMINVIS0' })).toBe(true);
    expect(install.botProtectionReady({ ...project, turnstile_source: 'byok', turnstile_sitekey: '0x4AAAAAAABYOKKEY0000000' })).toBe(true);
    expect(install.botProtectionReady({ ...project, turnstile_source: 'byok' })).toBe(true);
    expect(install.botProtectionReady({ ...project, turnstile_source: null })).toBe(false);
  });
});

describe('saveProjectDomains', () => {
  function serve(route: (request: FixtureRequest) => FixtureReply | undefined) {
    const fixture = createFixture({ route });
    installFetch(fixture);
    return fixture;
  }

  it('patches the domains of the app and returns what the server kept', async () => {
    const fixture = serve(({ method, url }) => (method === 'PATCH' && url.pathname === '/api/projects/p1' ? { status: 200, data: { ok: true, domains: ['app.example.com', 'localhost'] } } : undefined));
    const saved = await install.saveProjectDomains('p1', 'App.example.com, localhost');
    expect(saved).toEqual(['app.example.com', 'localhost']);
    expect(fixture.requests.filter((request) => request.method === 'PATCH').map((request) => [request.url, request.body])).toEqual([['/api/projects/p1', { domains: 'App.example.com, localhost' }]]);
  });

  it('encodes the app id in the path', async () => {
    const fixture = serve(({ method }) => (method === 'PATCH' ? { status: 200, data: { ok: true, domains: [] } } : undefined));
    await install.saveProjectDomains('p 1/x', '');
    expect(fixture.requests.find((request) => request.method === 'PATCH')?.url).toBe('/api/projects/p%201%2Fx');
  });

  it('rejects with the server answer when the domains are refused', async () => {
    serve(({ method }) => (method === 'PATCH' ? { status: 400, data: { error: 'invalid domain' } } : undefined));
    await expect(install.saveProjectDomains('p1', 'bad host')).rejects.toThrow('invalid domain');
  });
});
