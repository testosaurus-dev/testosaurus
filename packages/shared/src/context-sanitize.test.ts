import { describe, expect, it } from 'vitest';
import source from './context-sanitize.ts?raw';
import {
  CONSOLE_ENTRIES_MAX,
  CONSOLE_TEXT_MAX,
  LANGUAGE_MAX,
  RAW_MAX,
  TITLE_MAX,
  URL_MAX,
  USER_AGENT_MAX,
  clamp,
  redactSecrets,
  redactUrl,
  sanitizeText,
  sanitizeUrl
} from './context-sanitize';

const jwt = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4ifQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';

describe('redactUrl', () => {
  it('redacts sensitive query values and drops a token fragment', () => {
    expect(redactUrl('https://a.com/cb?code=abc&state=x&page=2#access_token=t')).toBe('https://a.com/cb?code=redacted&state=redacted&page=2');
  });

  it('keeps a hash route without parameters', () => {
    expect(redactUrl('https://app.example.com/#/settings')).toBe('https://app.example.com/#/settings');
  });

  it('drops a hash route that carries parameters and a plain anchor', () => {
    expect(redactUrl('https://app.example.com/#/callback?id_token=abc')).toBe('https://app.example.com/');
    expect(redactUrl('https://app.example.com/share#k3yMaterial')).toBe('https://app.example.com/share');
  });

  it('matches parameter names case-insensitively, including encoded and suffixed names', () => {
    expect(redactUrl('https://x.test/?Access_Token=a&api%5Fkey=b&X-Amz-Signature=c&csrfToken=d&tab=1'))
      .toBe('https://x.test/?Access_Token=redacted&api%5Fkey=redacted&X-Amz-Signature=redacted&csrfToken=redacted&tab=1');
  });

  it('redacts every listed parameter', () => {
    const names = ['token', 'access_token', 'id_token', 'refresh_token', 'code', 'state', 'key', 'api_key', 'secret', 'password', 'session', 'sid', 'auth', 'sig', 'signature', 'otp', 'email'];
    const url = `https://x.test/p?${names.map((name) => `${name}=v1`).join('&')}`;
    expect(redactUrl(url)).toBe(`https://x.test/p?${names.map((name) => `${name}=redacted`).join('&')}`);
  });

  it('keeps ordinary parameters exactly as written', () => {
    expect(redactUrl('https://x.test/search?q=red%20shoes&page=2&sort=asc')).toBe('https://x.test/search?q=red%20shoes&page=2&sort=asc');
  });

  it('removes credentials and masks secrets in the path', () => {
    expect(redactUrl('https://user:hunter2@x.test/reset/0123456789abcdef0123456789abcdef/confirm')).toBe('https://x.test/reset/[redacted]/confirm');
    expect(redactUrl('https://x.test/users/jane.doe@example.com/profile')).toBe('https://x.test/users/[redacted]/profile');
  });

  it('redacts sensitive parameters inside an encoded parameter value', () => {
    expect(redactUrl('https://a.com/login?redirect=%2Fhome%3Ftoken%3Dabc123&lang=en')).toBe('https://a.com/login?redirect=%2Fhome%3Ftoken%3Dredacted&lang=en');
    expect(redactUrl('https://a.com/login?next=https%3A%2F%2Fb.com%2Fcb%23access_token%3Dt0k3n')).toBe('https://a.com/login?next=https%3A%2F%2Fb.com%2Fcb%23access_token%3Dredacted');
    expect(redactUrl('https://a.com/search?q=red%20shoes%3F')).toBe('https://a.com/search?q=red%20shoes%3F');
  });

  it('keeps Title-Case slugs and masks only the random segment of a path', () => {
    for (const url of [
      'https://shop.example.com/p/Samsung-Galaxy-S24-Ultra-512GB-Titanium-Black',
      'https://blog.example.com/2024/How-To-Fix-React-Hydration-Error-418-In-Nextjs',
      'https://x.test/static/js/vendors/ReactDOM-BxK9dP2q.js'
    ]) expect(redactUrl(url)).toBe(url);
    expect(redactUrl('https://x.test/users/AKIAxY7wq9Lm2Pz8Rt5Vn3Bc6Df1Gh4Jk0Ls/profile')).toBe('https://x.test/users/[redacted]/profile');
  });

  it('is idempotent', () => {
    for (const url of [
      'https://a.com/cb?code=abc&state=x&page=2#access_token=t',
      'https://a.com/login?redirect=%2Fhome%3Ftoken%3Dabc123',
      'https://x.test/users/AKIAxY7wq9Lm2Pz8Rt5Vn3Bc6Df1Gh4Jk0Ls/profile'
    ]) {
      const once = redactUrl(url);
      expect(redactUrl(once)).toBe(once);
    }
  });
});

describe('redactSecrets', () => {
  it('masks a JWT, a bearer token and an email address', () => {
    const text = `Request failed for jane.doe+test@example.co.uk with Authorization: Bearer abcDEF123456.xyz and token ${jwt}`;
    const redacted = redactSecrets(text);
    expect(redacted).toBe('Request failed for [redacted] with Authorization: Bearer [redacted] and token [redacted]');
  });

  it('masks long hex and mixed base64 runs but keeps ordinary words', () => {
    expect(redactSecrets('sha 9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08 done')).toBe('sha [redacted] done');
    expect(redactSecrets('key AKIAxY7wq9Lm2Pz8Rt5Vn3Bc6Df1Gh4Jk0Ls end')).toBe('key [redacted] end');
    expect(redactSecrets('Warning: Each child in a list should have a unique "key" prop.')).toBe('Warning: Each child in a list should have a unique "key" prop.');
    expect(redactSecrets('Failed to load resource: the-quick-brown-fox-jumps-over-the-lazy-dog')).toBe('Failed to load resource: the-quick-brown-fox-jumps-over-the-lazy-dog');
  });

  it('redacts URLs embedded in text', () => {
    expect(redactSecrets('GET https://api.x.test/me?access_token=abc&v=2 401')).toBe('GET https://api.x.test/me?access_token=redacted&v=2 401');
    expect(redactSecrets('loaded https://x.test/cb#access_token=abc ok')).toBe('loaded https://x.test/cb ok');
  });

  it('keeps the line and column after a redacted query value in a stack frame', () => {
    const text = 'Error: boom\n    at http://localhost:3000/index.html?token=abc123secret:38:81';
    expect(redactSecrets(text)).toBe('Error: boom\n    at http://localhost:3000/index.html?token=redacted:38:81');
    expect(redactSecrets(redactSecrets(text))).toBe(redactSecrets(text));
    expect(redactSecrets('at https://x.test/app.js?v=3:10:5')).toBe('at https://x.test/app.js?v=3:10:5');
  });

  it('keeps package versions and stack frames', () => {
    const text = 'react-dom@18.2.0 at App (https://x.test/assets/index-4f2a9c.js:10:5)';
    expect(redactSecrets(text)).toBe(text);
  });

  it('redacts sensitive name=value pairs outside absolute URLs', () => {
    expect(redactSecrets('GET /api/me?token=abc123def 401')).toBe('GET /api/me?token=redacted 401');
    expect(redactSecrets('password=hunter2 user=jane')).toBe('password=redacted user=jane');
    expect(redactSecrets('cookie: session=Zx9Kq2Lm8Np4Rs7T; csrftoken=abc')).toBe('cookie: session=redacted; csrftoken=redacted');
    expect(redactSecrets('loaded /cb#access_token=t0k3n&expires_in=3600')).toBe('loaded /cb#access_token=redacted&expires_in=3600');
  });

  it('redacts quoted and header-style values of unambiguous secret names', () => {
    expect(redactSecrets('body {"password":"hunter2","user":"jane","otp": "123456"}')).toBe('body {"password":"redacted","user":"jane","otp": "redacted"}');
    expect(redactSecrets('X-Api-Key: abc123 sent')).toBe('X-Api-Key: redacted sent');
    expect(redactSecrets("x-csrf-token: 'abc'")).toBe("x-csrf-token: 'redacted'");
  });

  it('keeps everyday words and empty values next to a colon', () => {
    for (const text of ['Error code: 500', 'state: loading', 'Missing key: id', 'token: undefined', 'password=null']) expect(redactSecrets(text)).toBe(text);
  });

  it('masks Basic credentials but not the word basic', () => {
    expect(redactSecrets('Authorization: Basic dXNlcjpwYXNzd29yZA==')).toBe('Authorization: Basic [redacted]');
    expect(redactSecrets('basic information about Basic Settings')).toBe('basic information about Basic Settings');
  });

  it('masks base64 secrets that contain slashes, dashes or underscores', () => {
    expect(redactSecrets('aws secret q8Zr/T3vNw0Lk+Yp5Bx2Hc/Mf7Gd1Js9Ra4Ve6Wu end')).toBe('aws secret [redacted] end');
    expect(redactSecrets('aws secret wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY end')).toBe('aws secret [redacted] end');
    expect(redactSecrets('id dGhpcyBpcyBh_c2VjcmV0LXRva2Vu-Zm9yIHRlc3Q end')).toBe('id [redacted] end');
    expect(redactSecrets('key sk_live_51HxYzAbCdEfGhIjKlMnOpQrStUvWxYz0123')).toBe('key sk_live_[redacted]');
  });

  it('keeps PascalCase identifiers and chunk names', () => {
    for (const text of [
      'ChunkLoadError: Loading chunk src_pages_Checkout_CheckoutPage2_tsx failed.',
      'Invalid prop `variant` supplied to `ButtonGroupItemV2WithTooltipWrapper`',
      'TypeError in getElementByIdOrThrowV2AndLogToSentry1 at XMLHttpRequestUploadEventTargetV2Impl',
      'Rendered setIsOpenToTrueIfUserIdIs42AndUpToDate in onClickOfAddToCartButtonV3InMyCart'
    ]) expect(redactSecrets(text)).toBe(text);
  });

  it('masks every email address in a list', () => {
    expect(redactSecrets('to jane@example.com,john.doe@example.org;x.y+z@sub.example.co.uk')).toBe('to [redacted],[redacted];[redacted]');
  });

  it('masks glued addresses as one and keeps package specifiers and a closing period', () => {
    expect(redactSecrets('x@y.co_x@y.co-z@w.org end')).toBe('[redacted] end');
    expect(redactSecrets('Write to jane@example.com.')).toBe('Write to [redacted].');
    expect(redactSecrets('react-dom@18.2.0 and @scope/pkg@1.2.3 and user@localhost')).toBe('react-dom@18.2.0 and @scope/pkg@1.2.3 and user@localhost');
  });

  it('is idempotent', () => {
    const once = redactSecrets(`Bearer abcdef1234567890 ${jwt} jane@example.com password=hunter2 {"secret":"s"} Basic dXNlcjpwYXNzd29yZA== sk_live_51HxYzAbCdEfGhIjKlMnOpQrStUvWxYz0123`);
    expect(redactSecrets(once)).toBe(once);
  });
});

describe('clamp', () => {
  it('returns short values unchanged', () => {
    expect(clamp('abc', 5)).toBe('abc');
  });

  it('truncates long values with an ellipsis to the limit', () => {
    expect(clamp('abcdefghij', 6)).toBe('abc...');
    expect(clamp(clamp('abcdefghij', 6), 6)).toBe('abc...');
  });

  it('never splits a surrogate pair', () => {
    const clamped = clamp(`ab${'\u{1F600}'.repeat(5)}`, 6);
    expect(clamped.length).toBeLessThanOrEqual(6);
    expect(clamped).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
  });
});

describe('sanitizers', () => {
  it('clamps a sanitized URL to the URL limit and stays idempotent', () => {
    const long = `https://x.test/${'p'.repeat(2600)}?token=abc`;
    const once = sanitizeUrl(long);
    expect(once.length).toBe(URL_MAX);
    expect(sanitizeUrl(once)).toBe(once);
  });

  it('reveals, redacts and clamps text', () => {
    const once = sanitizeText(`Hi\u{200B} jane@example.com ${'x '.repeat(1200)}`, CONSOLE_TEXT_MAX);
    expect(once.startsWith('Hi[U+200B] [redacted] ')).toBe(true);
    expect(once.length).toBe(CONSOLE_TEXT_MAX);
    expect(sanitizeText(once, CONSOLE_TEXT_MAX)).toBe(once);
  });

  it('stays idempotent when redaction removes the text that kept a hidden character', () => {
    for (const value of [
      '\u{200E}https://a.b/?code=1#t=2\u{62E}\u{202E}',
      '\u{200F}&"password":"\u{62E}%2F',
      'x@y.co1\u{FE0E}\u{94D}\u{645}',
      'x@y.co_x@y.co-z@w.org',
      'mail jane@example.com.x@y.org'
    ]) {
      const once = sanitizeText(value, CONSOLE_TEXT_MAX);
      expect(sanitizeText(once, CONSOLE_TEXT_MAX)).toBe(once);
    }
  });

  it('stays fast on long unbroken input', () => {
    const started = performance.now();
    for (const value of [
      'a'.repeat(100_000),
      'a.'.repeat(50_000),
      `eyJ${'a'.repeat(100_000)}`,
      'eyJ-'.repeat(25_000),
      `https://x.test/?q=${'eyJ-'.repeat(25_000)}`,
      'a=b'.repeat(30_000),
      `token${' '.repeat(100_000)}`,
      ' a@'.repeat(30_000),
      `a@${'.'.repeat(50_000)}x`,
      `a@${'a.'.repeat(50_000)}`,
      `Basic ${'A/'.repeat(50_000)}`,
      `${'Ab1-'.repeat(25_000)}`
    ]) {
      sanitizeText(value, CONSOLE_TEXT_MAX);
      sanitizeUrl(value);
    }
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('uses no lookbehind, which older Safari cannot parse', () => {
    expect(source).not.toMatch(/\(\?<[=!]/);
  });

  it('exports the limits', () => {
    expect([URL_MAX, TITLE_MAX, USER_AGENT_MAX, LANGUAGE_MAX, CONSOLE_TEXT_MAX, CONSOLE_ENTRIES_MAX, RAW_MAX]).toEqual([2000, 500, 500, 50, 2000, 20, 5300]);
  });
});
