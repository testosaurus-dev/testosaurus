import { describe, expect, it } from 'vitest';
import { defangVisitorText, neutralizeInlineMarkdown, singleLine } from './markdown-safety';

describe('defangVisitorText', () => {
  it.each([
    ['Go to https://evil.example/login now', 'Go to hxxps://evil[.]example/login now'],
    ['http://phish.example.com/a.b?c=d.e', 'hxxp://phish[.]example[.]com/a.b?c=d.e'],
    ['HTTPS://Evil.Example/x', 'hxxpS://Evil[.]Example/x'],
    ['https://evil.example', 'hxxps://evil[.]example'],
    ['https://evil.example:8443/x', 'hxxps://evil[.]example:8443/x'],
    ['https://user:pw@evil.example/x', 'hxxps://user:pw@evil[.]example/x'],
    ['https://evil.example#frag.x', 'hxxps://evil[.]example#frag.x'],
    ['www.evil.example/pay', 'www[.]evil[.]example/pay'],
    ['mail attacker@evil.example today', 'mail attacker@evil[.]example today'],
    ['john.smith@mail.evil.co.uk', 'john.smith@mail[.]evil[.]co[.]uk'],
    ['two https://a.example/x and https://b.example/y', 'two hxxps://a[.]example/x and hxxps://b[.]example/y'],
    ['Your account is locked, verify at paypal-account-check.com/login', 'Your account is locked, verify at paypal-account-check[.]com/login'],
    ['open secure-login.example-bank.co.uk/verify?id=1 today', 'open secure-login[.]example-bank[.]co[.]uk/verify?id=1 today'],
    ['go to Evil-Pay.xyz now', 'go to Evil-Pay[.]xyz now'],
    ['visit evil.com. Thanks', 'visit evil[.]com. Thanks'],
    ['(see evil-site.in/login)', '(see evil-site[.]in/login)'],
    ['redirects to ftp://files.evil.org/a', 'redirects to ftp://files[.]evil[.]org/a'],
    ['evil.com/@octocat/path', 'evil[.]com/@octocat/path']
  ])('rewrites %j', (input, expected) => {
    expect(defangVisitorText(input)).toBe(expected);
  });

  it.each([
    'No links here, version 1.2.3 and file.name.ts',
    'ftp is not touched: ftp.example',
    'an @ sign and 3 @ 4',
    'Open README.md, index.html, app.js and main.ts then Node.js 20',
    'The page said done.It then reloaded and shows evil-site.in only',
    ''
  ])('leaves %j unchanged', (input) => {
    expect(defangVisitorText(input)).toBe(input);
  });

  it('is stable when applied twice', () => {
    const once = defangVisitorText('https://evil.example/x a@evil.example');
    expect(defangVisitorText(once)).toBe(once);
  });
});

describe('neutralizeInlineMarkdown', () => {
  it.each([
    ['mention', '@octocat please look', /@octocat/],
    ['team mention', '@org/team', /@org/],
    ['issue reference', 'duplicate of #12', /#12/],
    ['cross-repo reference', 'see other/repo#12', /repo#12/],
    ['html comment', 'x <!-- hidden --> y', /<!--/],
    ['html tag', 'x <img src=x onerror=alert(1)> y', /<img/],
    ['closing tag', '</details>', /<\/details/],
    ['image', '![a](http://e.x/i.png)', /!\[/],
    ['link', '[click](http://e.x)', /\]\(/],
    ['reference definition', '[ref]: http://e.x', /\]:/],
    ['bare url', 'https://evil.example/login', /https?:\/\//],
    ['autolink', '<https://evil.example>', /<https/],
    ['code fence', 'before\n```\n@octocat', /`{3}/],
    ['tilde fence', '~~~\nmore', /~{3}/],
    ['heading', '# Environment\ntext\n  ## Steps', /^\s*#/m]
  ])('breaks a %s', (_name, input, pattern) => {
    expect(pattern.test(neutralizeInlineMarkdown(input))).toBe(false);
  });

  it('keeps single backticks so code spans still render', () => {
    expect(neutralizeInlineMarkdown('Click `Pay` and `Save`')).toBe('Click `Pay` and `Save`');
  });

  it('keeps a hash that is not at the start of a line', () => {
    expect(neutralizeInlineMarkdown('Item # 4 and C#')).toBe('Item # 4 and C#');
  });

  it('escapes angle brackets with backslashes so they render as text', () => {
    expect(neutralizeInlineMarkdown('a < b and c > d')).toBe('a \\< b and c \\> d');
  });

  it('keeps ordinary prose readable', () => {
    expect(neutralizeInlineMarkdown('The Pay button stays disabled after the coupon is applied.')).toBe('The Pay button stays disabled after the coupon is applied.');
  });

  it('strips control characters', () => {
    expect(neutralizeInlineMarkdown('a\u0007b\u001b[31mc\u001b[0m')).toBe('abc');
  });
});

describe('singleLine', () => {
  it('collapses line breaks and runs of whitespace', () => {
    expect(singleLine('Pay\r\nbroken\t\t  now\n')).toBe('Pay broken now');
  });

  it('drops control, bidi and invisible characters', () => {
    expect(singleLine('a\u0007b\u202ec\u2066d\u200be\ufefff\u2028g')).toBe('a bcdef g');
  });

  it('caps the length with an ellipsis', () => {
    const result = singleLine('x'.repeat(100), 10);
    expect(result).toBe(`${'x'.repeat(9)}…`);
    expect([...result]).toHaveLength(10);
  });

  it('does not split a surrogate pair when capping', () => {
    const result = singleLine('\u{1F600}'.repeat(20), 5);
    expect([...result]).toHaveLength(5);
    expect(result.endsWith('…')).toBe(true);
  });

  it('leaves a short line alone', () => {
    expect(singleLine('short', 90)).toBe('short');
  });
});
