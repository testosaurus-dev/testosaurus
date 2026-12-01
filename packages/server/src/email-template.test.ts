import { describe, expect, it } from 'vitest';
import { brandedEmail, escapeHtml } from './email-template';

describe('escapeHtml', () => {
  it('neutralizes html-sensitive characters', () => {
    expect(escapeHtml('<b class="x">&\'')).toBe('&lt;b class=&quot;x&quot;&gt;&amp;&#39;');
  });

  it('leaves safe text untouched', () => {
    expect(escapeHtml('plain text 123')).toBe('plain text 123');
  });
});

const ENV = { APP_BASE_URL: 'https://testosaurus.dev' };

describe('brandedEmail', () => {
  const base = {
    heading: 'Reset your password',
    bodyHtml: '<p style="margin:0;">Hi there</p>',
    button: { label: 'Choose a new password', href: 'https://example.com/reset?token=abc123' }
  };

  it('renders the button href, imprint footer and no script tags', () => {
    const email = brandedEmail(ENV, base);
    expect(email.html).toContain('href="https://example.com/reset?token=abc123"');
    expect(email.html).toContain('Choose a new password');
    expect(email.html).toContain('Goose Data S.R.L.');
    expect(email.html).toContain('Strada Liviu Rebreanu nr. 10');
    expect(email.html).toContain('support@testosaurus.dev');
    expect(email.html).not.toContain('<script');
  });

  it('draws the wordmark with a separate dot, on the paper canvas with a 4px card', () => {
    const html = brandedEmail(ENV, base).html;
    expect(html).toContain('>testosaurus<span style="color:#137a45;">.</span></span>');
    expect(html).toContain('font-size:26px;font-weight:760');
    expect(html).toContain('background-color:#fbfbf7');
    expect(html).toContain('border:1px solid #e2e4dc;border-radius:4px');
    expect(html).toContain('width="600"');
    expect(html).not.toContain('#4ADE80');
    expect(html).not.toContain('Testosaurus</td>');
  });

  it('sets the headline and body in the Inter stack at the spec sizes', () => {
    const html = brandedEmail(ENV, base).html;
    expect(html).toContain('<h1 style="margin:0 0 16px 0;font-family:Inter, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif;font-size:22px;line-height:1.3;font-weight:700;color:#0b0f0c;">Reset your password</h1>');
    expect(html).toContain('font-size:15px;line-height:1.6;color:#2e352f;');
  });

  it('draws an ink button, 44px tall, with a paper label and no green', () => {
    const html = brandedEmail(ENV, base).html;
    expect(html).toContain('<td bgcolor="#0b0f0c" style="border-radius:4px;">');
    expect(html).toContain('padding:14px 24px;');
    expect(html).toContain('font-size:14px;line-height:16px;font-weight:600;color:#fbfbf7;');
    expect(html).toContain('white-space:nowrap;');
    expect(html).not.toMatch(/bgcolor="#4ade80"/i);
  });

  it('keeps the reset url in the plain text version', () => {
    const email = brandedEmail(ENV, base);
    expect(email.text).toContain('https://example.com/reset?token=abc123');
    expect(email.text).toContain('Reset your password');
    expect(email.text).toContain('support@testosaurus.dev');
  });

  it('renders the mascot as an absolute-url image with alt text', () => {
    const email = brandedEmail(ENV, { ...base, mascot: { file: 'testo-typing.png', alt: 'Testo typing' } });
    expect(email.html).toContain('src="https://testosaurus.dev/assets/testo/testo-typing.png"');
    expect(email.html).toContain('alt="Testo typing"');
    expect(email.html).toContain('width="88"');
  });

  it('sizes the pose with poseSize', () => {
    const email = brandedEmail(ENV, { ...base, mascot: { file: 'testo-typing.png', alt: 'Testo typing' }, poseSize: 64 });
    expect(email.html).toContain('width="64"');
    expect(email.html).not.toContain('width="88"');
  });

  it('renders the eyebrow in the mono stack above the headline, muted unless a colour is given', () => {
    const plain = brandedEmail(ENV, { ...base, eyebrow: { text: 'password' } }).html;
    expect(plain).toContain('font-family:Menlo, Consolas, monospace;font-size:12px;line-height:16px;color:#586155;">password</p>');
    expect(plain.indexOf('>password</p>')).toBeLessThan(plain.indexOf('<h1'));
    const coloured = brandedEmail(ENV, { ...base, eyebrow: { text: 'CRITICAL', color: '#c8102e' } }).html;
    expect(coloured).toContain('color:#c8102e;">CRITICAL</p>');
    expect(brandedEmail(ENV, base).html).not.toContain('Menlo');
  });

  it('escapes the eyebrow, the expiry line and the ignore line', () => {
    const html = brandedEmail(ENV, { ...base, eyebrow: { text: '<i>x</i>' }, expiryLine: '<b>1h</b>', ignoreLine: 'Ignore <script>x</script>' }).html;
    expect(html).toContain('&lt;i&gt;x&lt;/i&gt;');
    expect(html).toContain('&lt;b&gt;1h&lt;/b&gt;');
    expect(html).toContain('Ignore &lt;script&gt;x&lt;/script&gt;');
    expect(html).not.toContain('<script');
  });

  it('puts the expiry line right after the button in one wrapping block, not in a table cell that stretches the button', () => {
    const email = brandedEmail(ENV, { ...base, expiryLine: 'The link works for one hour.' });
    const block = email.html.slice(email.html.indexOf('<div style="margin:24px 0 0 0;">'), email.html.indexOf('</div>', email.html.indexOf('<div style="margin:24px 0 0 0;">')));
    expect(block).toContain('Choose a new password</a></td></tr></table><span');
    expect(block).toContain('The link works for one hour.</span>');
    expect(block).toContain('display:inline-block;vertical-align:middle;');
    expect(block.indexOf('Choose a new password')).toBeLessThan(block.indexOf('The link works for one hour.'));
    expect(email.text).toContain('https://example.com/reset?token=abc123\nThe link works for one hour.');
  });

  it('shows no expiry line without a button or when none is given', () => {
    expect(brandedEmail(ENV, base).html).not.toContain('padding-left:16px');
    expect(brandedEmail(ENV, { heading: 'Hi', bodyHtml: '<p>x</p>', expiryLine: 'one hour' }).html).not.toContain('one hour');
  });

  it('renders the ignore line once, after the button and before the footer, in both parts', () => {
    const email = brandedEmail(ENV, { ...base, ignoreLine: "If you didn't sign up, ignore this email.", linkFallback: true });
    expect(email.html.split("If you didn&#39;t sign up, ignore this email.")).toHaveLength(2);
    const at = email.html.indexOf('ignore this email.');
    expect(at).toBeGreaterThan(email.html.indexOf('If the button does not work'));
    expect(at).toBeLessThan(email.html.indexOf('Goose Data S.R.L.'));
    expect(email.text.split("If you didn't sign up, ignore this email.")).toHaveLength(2);
  });

  it('has no ignore line unless one is given', () => {
    expect(brandedEmail(ENV, base).html).not.toContain('ignore');
    expect(brandedEmail(ENV, base).text).not.toContain('ignore');
  });

  it('closes with the muted footer, the company line and the support address', () => {
    const html = brandedEmail(ENV, base).html;
    expect(html).toContain('font-size:12px;line-height:18px;color:#586155;">Goose Data S.R.L.');
    expect(html).toContain('<br>support@testosaurus.dev');
  });

  it('omits the mascot row when no pose is given', () => {
    expect(brandedEmail(ENV, base).html).not.toContain('/assets/testo/');
  });

  it('uses the explicit body text when provided', () => {
    const email = brandedEmail(ENV, { ...base, bodyText: 'plain body' });
    expect(email.text).toContain('plain body');
    expect(email.text).not.toContain('<p');
  });

  it('derives plain text from the html body when no text is given', () => {
    const email = brandedEmail(ENV, {
      heading: 'Hi',
      bodyHtml: '<p>One</p><p><a href="https://x.test">Two</a></p><ol><li>Step A</li></ol>'
    });
    expect(email.text).toContain('One');
    expect(email.text).toContain('Two (https://x.test)');
    expect(email.text).toContain('- Step A');
    expect(email.text).not.toContain('<p>');
  });

  it('starts the text part with the unescaped heading', () => {
    const email = brandedEmail(ENV, { heading: escapeHtml("Your balance doesn't cover overage"), bodyHtml: '<p>x</p>' });
    expect(email.text.split('\n')[0]).toBe("Your balance doesn't cover overage");
    expect(email.text).not.toContain('&#39;');
  });

  it('uses an explicit plain text heading for the text part', () => {
    const email = brandedEmail(ENV, { heading: '<b>HIGH</b> · Checkout', textHeading: 'HIGH: Checkout', bodyHtml: '<p>x</p>' });
    expect(email.text.split('\n')[0]).toBe('HIGH: Checkout');
    expect(email.html).toContain('<b>HIGH</b> · Checkout');
  });

  it('adds a Manage email alerts link to both parts when given', () => {
    const email = brandedEmail(ENV, { ...base, manageAlertsUrl: 'https://testosaurus.dev/dashboard/?view=usage' });
    expect(email.html).toContain('href="https://testosaurus.dev/dashboard/?view=usage"');
    expect(email.html).toContain('Manage email alerts');
    expect(email.text).toContain('Manage email alerts: https://testosaurus.dev/dashboard/?view=usage');
  });

  it('omits the Manage email alerts link by default', () => {
    const email = brandedEmail(ENV, base);
    expect(email.html).not.toContain('Manage email alerts');
    expect(email.text).not.toContain('Manage email alerts');
  });

  it('repeats the button link as visible text under the button when asked to', () => {
    const email = brandedEmail(ENV, { ...base, button: { label: 'Open', href: 'https://example.com/a?x=1&y=2' }, linkFallback: true });
    expect(email.html).toContain('If the button does not work, open this link: <a href="https://example.com/a?x=1&amp;y=2"');
    expect(email.html).toContain('>https://example.com/a?x=1&amp;y=2</a>');
    expect(email.html.indexOf('If the button does not work')).toBeGreaterThan(email.html.indexOf('>Open</a>'));
    expect(email.text).toContain('If the button does not work, open this link: https://example.com/a?x=1&y=2');
    expect(email.text.split('https://example.com/a?x=1&y=2')).toHaveLength(2);
  });

  it('shows no visible link copy by default or without a button', () => {
    expect(brandedEmail(ENV, base).html).not.toContain('If the button does not work');
    expect(brandedEmail(ENV, base).text).not.toContain('If the button does not work');
    const noButton = brandedEmail(ENV, { heading: 'Hi', bodyHtml: '<p>x</p>', linkFallback: true });
    expect(noButton.html).not.toContain('If the button does not work');
    expect(noButton.text).not.toContain('If the button does not work');
  });

  it('renders a secondary link and footer note when provided', () => {
    const email = brandedEmail(ENV, {
      ...base,
      secondaryLink: { label: 'Open in dashboard', href: 'https://dash.example.com/' },
      footerNote: 'Category: bug'
    });
    expect(email.html).toContain('Open in dashboard');
    expect(email.html).toContain('Category: bug');
  });

  it('derives the mascot origin and the support address from APP_BASE_URL', () => {
    const email = brandedEmail({ APP_BASE_URL: 'https://feedback.example.org' }, { ...base, mascot: { file: 'testo-typing.png', alt: 'Testo typing' } });
    expect(email.html).toContain('src="https://feedback.example.org/assets/testo/testo-typing.png"');
    expect(email.html).toContain('<br>support@feedback.example.org');
    expect(email.text).toContain('support@feedback.example.org');
    expect(email.html).not.toContain('testosaurus.dev');
    expect(email.text).not.toContain('testosaurus.dev');
  });

  it('falls back to the local dev origin when APP_BASE_URL is missing', () => {
    const email = brandedEmail({}, { ...base, mascot: { file: 'testo-typing.png', alt: 'Testo typing' } });
    expect(email.html).toContain('src="http://localhost:8787/assets/testo/testo-typing.png"');
    expect(email.html).toContain('<br>support@localhost');
    expect(email.text).toContain('support@localhost');
  });
});
