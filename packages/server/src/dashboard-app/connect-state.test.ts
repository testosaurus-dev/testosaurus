// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  agentName,
  captureConnectRequest,
  clearConnectRequest,
  formatUserCode,
  normalizeConnectDomain,
  normalizeUserCode,
  readConnectRequest,
  storeConnectCode
} from './connect-state';

let verificationCallbackUrl: typeof import('./access-api').verificationCallbackUrl;

beforeAll(async () => {
  const root = document.createElement('div');
  root.id = 'root';
  document.body.append(root);
  ({ verificationCallbackUrl } = await import('./access-api'));
});

function visit(search: string): void {
  window.history.replaceState({}, '', window.location.origin + '/dashboard/' + search);
}

beforeEach(() => {
  clearConnectRequest();
  visit('');
});

afterEach(() => {
  clearConnectRequest();
  visit('');
});

describe('user code helpers', () => {
  it('normalizes case, spaces, hyphens and en dashes', () => {
    expect(normalizeUserCode('bcdf-ghjk')).toBe('BCDFGHJK');
    expect(normalizeUserCode(' BCDF GHJK ')).toBe('BCDFGHJK');
    expect(normalizeUserCode('BCDF–GHJK')).toBe('BCDFGHJK');
    expect(normalizeUserCode('BCDFGHJK')).toBe('BCDFGHJK');
  });

  it('rejects wrong lengths and letters outside the alphabet', () => {
    expect(normalizeUserCode('')).toBeNull();
    expect(normalizeUserCode('BCDFGHJ')).toBeNull();
    expect(normalizeUserCode('BCDFGHJKL')).toBeNull();
    expect(normalizeUserCode('BCDFGHJA')).toBeNull();
    expect(normalizeUserCode('BCDFGHJ1')).toBeNull();
    expect(normalizeUserCode('<script>')).toBeNull();
  });

  it('formats a code as XXXX-XXXX', () => {
    expect(formatUserCode('BCDFGHJK')).toBe('BCDF-GHJK');
  });
});

describe('agentName', () => {
  it('maps the fixed client list and falls back for anything else', () => {
    expect(agentName('claude-code')).toBe('Claude Code');
    expect(agentName('codex')).toBe('Codex');
    expect(agentName('cursor')).toBe('Cursor');
    expect(agentName('other')).toBe('your coding agent');
    expect(agentName('<img src=x>')).toBe('your coding agent');
    expect(agentName(null)).toBe('your coding agent');
    expect(agentName(undefined)).toBe('your coding agent');
  });
});

describe('captureConnectRequest', () => {
  it('stores a valid code and a known agent and removes both from the address bar', () => {
    visit('?connect=BCDFGHJK&agent=claude-code&project=p1');
    expect(captureConnectRequest()).toEqual({ code: 'BCDFGHJK', agent: 'claude-code' });
    expect(window.location.search).toBe('?project=p1');
    expect(JSON.parse(sessionStorage.getItem('testosaurus.connect')!)).toEqual({ code: 'BCDFGHJK', agent: 'claude-code' });
    expect(readConnectRequest()).toEqual({ code: 'BCDFGHJK', agent: 'claude-code' });
  });

  it('accepts a lowercase code with a hyphen', () => {
    visit('?connect=bcdf-ghjk');
    expect(captureConnectRequest()?.code).toBe('BCDFGHJK');
  });

  it('stores manual entry for an empty connect value', () => {
    visit('?connect=');
    expect(captureConnectRequest()).toEqual({ code: null, agent: null });
    expect(window.location.search).toBe('');
    expect(readConnectRequest()).toEqual({ code: null, agent: null });
  });

  it('keeps no malformed code and ignores unknown agents', () => {
    visit('?connect=nonsense&agent=evil');
    expect(captureConnectRequest()).toEqual({ code: null, agent: null });
    expect(window.location.search).toBe('');
    expect(JSON.stringify(sessionStorage.getItem('testosaurus.connect'))).not.toContain('nonsense');
  });

  it('does nothing without a connect parameter', () => {
    visit('?agent=codex');
    expect(captureConnectRequest()).toBeNull();
    expect(window.location.search).toBe('?agent=codex');
    expect(readConnectRequest()).toBeNull();
  });

  it('returns the stored request on a later load without parameters', () => {
    visit('?connect=BCDFGHJK&agent=codex');
    captureConnectRequest();
    expect(window.location.search).toBe('');
    expect(captureConnectRequest()).toEqual({ code: 'BCDFGHJK', agent: 'codex' });
  });

  it('a newer link replaces the stored request', () => {
    visit('?connect=BCDFGHJK');
    captureConnectRequest();
    visit('?connect=TVWXZBCD&agent=cursor');
    expect(captureConnectRequest()).toEqual({ code: 'TVWXZBCD', agent: 'cursor' });
  });
});

describe('stored request', () => {
  it('discards stored values that fail validation', () => {
    sessionStorage.setItem('testosaurus.connect', JSON.stringify({ code: 'not a code', agent: 'evil' }));
    expect(readConnectRequest()).toEqual({ code: null, agent: null });
    sessionStorage.setItem('testosaurus.connect', 'not json');
    expect(readConnectRequest()).toBeNull();
    sessionStorage.setItem('testosaurus.connect', '[]');
    expect(readConnectRequest()).toBeNull();
  });

  it('storeConnectCode updates the code and keeps the agent', () => {
    visit('?connect=&agent=codex');
    captureConnectRequest();
    storeConnectCode('BCDFGHJK');
    expect(readConnectRequest()).toEqual({ code: 'BCDFGHJK', agent: 'codex' });
    storeConnectCode(null);
    expect(readConnectRequest()).toEqual({ code: null, agent: 'codex' });
  });

  it('clearConnectRequest removes the request', () => {
    visit('?connect=BCDFGHJK');
    captureConnectRequest();
    clearConnectRequest();
    expect(readConnectRequest()).toBeNull();
    expect(sessionStorage.getItem('testosaurus.connect')).toBeNull();
  });
});

describe('verificationCallbackUrl', () => {
  it('carries the pending code without a hyphen and the agent', () => {
    visit('?connect=BCDF-GHJK&agent=claude-code');
    captureConnectRequest();
    const url = new URL(verificationCallbackUrl());
    expect(url.pathname).toBe('/dashboard/');
    expect(url.searchParams.get('connect')).toBe('BCDFGHJK');
    expect(url.searchParams.get('agent')).toBe('claude-code');
  });

  it('carries an empty connect value for manual entry', () => {
    visit('?connect=');
    captureConnectRequest();
    const url = new URL(verificationCallbackUrl());
    expect(url.searchParams.get('connect')).toBe('');
    expect(url.searchParams.has('agent')).toBe(false);
  });

  it('adds nothing without a pending request', () => {
    const url = new URL(verificationCallbackUrl());
    expect(url.searchParams.has('connect')).toBe(false);
    expect(url.searchParams.has('agent')).toBe(false);
  });
});

describe('normalizeConnectDomain', () => {
  const serverAnswers: Array<[string, string | null]> = [
    ['localhost', 'localhost'],
    ['app.example.com', 'app.example.com'],
    ['APP.Example.COM', 'app.example.com'],
    ['https://shop.example.com/checkout', 'shop.example.com'],
    ['http://localhost:3000', 'localhost'],
    ['127.0.0.1', '127.0.0.1'],
    ['*.vercel.app', null],
    ['', null],
    [' ', null],
    ['exa mple.com', null],
    ['example..com', null],
    ['-bad.example.com', null],
    ['foo.', 'foo'],
    ['ftp://example.com', null],
    ['a'.repeat(64) + '.com', null],
    ['user@example.com', 'example.com'],
    ['example.com:8080', 'example.com'],
    ['Example.com.', 'example.com'],
    ['http://[::1]/', null],
    ['999.1.1.1', null],
    ['a_b.com', null],
    ['bücher.example', 'xn--bcher-kva.example'],
    ['\u0007x.com', null],
    ['https://', null],
    ['localhost:8080/path?x=1', 'localhost'],
    ['x.com/#frag', 'x.com']
  ];

  it.each(serverAnswers)('agrees with the server normalizeDomainEntry for %j', (sample, expected) => {
    expect(normalizeConnectDomain(sample)).toBe(expected);
  });

  it('rejects the wildcard that the server would return as a wildcard', () => {
    expect(normalizeConnectDomain('*')).toBeNull();
  });
});

describe('storage that refuses writes', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps the request in memory', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    visit('?connect=BCDFGHJK&agent=codex');
    captureConnectRequest();
    expect(readConnectRequest()).toEqual({ code: 'BCDFGHJK', agent: 'codex' });
    clearConnectRequest();
    expect(readConnectRequest()).toBeNull();
  });

  it('keeps the request in memory when storage cannot be read', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    visit('?connect=BCDFGHJK');
    captureConnectRequest();
    expect(readConnectRequest()?.code).toBe('BCDFGHJK');
  });
});
