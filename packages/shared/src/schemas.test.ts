import { describe, expect, it } from 'vitest';
import { contextSnapshotSchema, distilledReportSchema, REPORTER_CONSENT_VERSION, reporterContactSchema, reportGrantRequestSchema, reportGrantSchema, submitPayloadSchema, widgetThemeSchema } from './schemas';
import { defaultWidgetTheme } from './widget-theme';

const validPayload = {
  raw: 'The checkout button does nothing when I click it.',
  context: {
    url: 'https://app.example.com/checkout',
    title: 'Checkout',
    userAgent: 'Mozilla/5.0 (test)',
    viewport: { width: 1440, height: 900 },
    language: 'en-US',
    console: [{ level: 'error', text: 'TypeError: x is not a function', time: '2026-08-05T00:00:00.000Z' }]
  }
};

describe('submitPayloadSchema', () => {
  it('accepts a valid payload', () => {
    expect(submitPayloadSchema.safeParse(validPayload).success).toBe(true);
  });

  it('rejects empty raw', () => {
    expect(submitPayloadSchema.safeParse({ ...validPayload, raw: '' }).success).toBe(false);
  });

  it('keeps the last 20 console entries', () => {
    const context = {
      ...validPayload.context,
      console: Array.from({ length: 25 }, (_, index) => ({ level: 'warn', text: `entry ${index}`, time: 't' }))
    };
    const parsed = submitPayloadSchema.parse({ ...validPayload, context });
    expect(parsed.context.console).toHaveLength(20);
    expect(parsed.context.console[0].text).toBe('entry 5');
    expect(parsed.context.console[19].text).toBe('entry 24');
  });

  it('accepts a full 5000-character message with the tag suffix and rejects longer raw text', () => {
    const raw = `${'a'.repeat(5000)}\n\n[tags: bug, ui]`;
    expect(submitPayloadSchema.parse({ ...validPayload, raw }).raw).toBe(raw);
    expect(submitPayloadSchema.safeParse({ ...validPayload, raw: 'a'.repeat(5301) }).success).toBe(false);
  });

  it('reveals invisible characters in the raw text, the title and console text', () => {
    const hidden = '\u{E0049}\u{E0067}';
    const parsed = submitPayloadSchema.parse({
      ...validPayload,
      raw: `Pay button does nothing.${hidden}`,
      context: { ...validPayload.context, title: 'Check\u202Eout', console: [{ level: 'error', text: `boom\u200B${hidden}`, time: 't' }] }
    });
    expect(parsed.raw).toBe('Pay button does nothing.[U+E0049][U+E0067]');
    expect(parsed.context.title).toBe('Check[U+202E]out');
    expect(parsed.context.console[0].text).toBe('boom[U+200B][U+E0049][U+E0067]');
  });

  it('clamps oversized context fields instead of rejecting them', () => {
    const parsed = submitPayloadSchema.parse({
      ...validPayload,
      context: {
        ...validPayload.context,
        url: `https://app.example.com/${'p'.repeat(2500)}`,
        title: 't'.repeat(700),
        userAgent: 'u'.repeat(700),
        language: 'l'.repeat(80),
        console: [{ level: 'error', text: 'x'.repeat(2600), time: 't' }]
      }
    });
    expect(parsed.context.url).toHaveLength(2000);
    expect(parsed.context.title).toHaveLength(500);
    expect(parsed.context.userAgent).toHaveLength(500);
    expect(parsed.context.language).toHaveLength(50);
    expect(parsed.context.console[0].text).toHaveLength(2000);
    expect(parsed.context.console[0].text.endsWith('...')).toBe(true);
  });

  it('redacts URL secrets and console secrets', () => {
    const parsed = submitPayloadSchema.parse({
      ...validPayload,
      context: {
        ...validPayload.context,
        url: 'https://app.example.com/cb?code=abc&page=2#access_token=t',
        title: 'Inbox - jane@example.com',
        console: [{ level: 'error', text: 'GET https://api.example.com/me?token=abc failed with Bearer abcdefgh12345678', time: 't' }]
      }
    });
    expect(parsed.context.url).toBe('https://app.example.com/cb?code=redacted&page=2');
    expect(parsed.context.title).toBe('Inbox - [redacted]');
    expect(parsed.context.console[0].text).toBe('GET https://api.example.com/me?token=redacted failed with Bearer [redacted]');
  });

  it('gives identical output when parsed twice', () => {
    const input = {
      ...validPayload,
      raw: `Broken\u200B ${'r'.repeat(5200)}`,
      context: {
        ...validPayload.context,
        url: `https://app.example.com/${'p'.repeat(2500)}?token=abc#/x`,
        title: `Inbox\u202E jane@example.com ${'t'.repeat(700)}`,
        console: Array.from({ length: 22 }, () => ({ level: 'warn', text: `token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc ${'x'.repeat(2600)}`, time: 't' }))
      }
    };
    const once = submitPayloadSchema.parse(input);
    expect(submitPayloadSchema.parse(once)).toEqual(once);
    expect(contextSnapshotSchema.parse(JSON.parse(JSON.stringify(once.context)))).toEqual(once.context);
  });

  it('accepts an optional client submission id only when it is a UUID', () => {
    const id = '0b6f4f7e-6a7d-4c1b-9a43-0d4c8c3f2e1a';
    expect(submitPayloadSchema.parse({ ...validPayload, clientSubmissionId: id }).clientSubmissionId).toBe(id);
    expect(submitPayloadSchema.safeParse({ ...validPayload, clientSubmissionId: 'not-a-uuid' }).success).toBe(false);
  });
});

describe('submitPayloadSchema grant', () => {
  it('accepts a grant and caps its length', () => {
    expect(submitPayloadSchema.parse({ ...validPayload, grant: '1790000000.abc' }).grant).toBe('1790000000.abc');
    expect(submitPayloadSchema.safeParse({ ...validPayload, grant: '' }).success).toBe(false);
    expect(submitPayloadSchema.safeParse({ ...validPayload, grant: 'a'.repeat(201) }).success).toBe(false);
  });
});

describe('reportGrantRequestSchema', () => {
  const id = '3f2b8c1e-5d4a-4e6b-9a7c-1b2c3d4e5f60';

  it('accepts a token, an id and up to two distinct kinds', () => {
    expect(reportGrantRequestSchema.safeParse({ turnstileToken: 'tok', clientSubmissionId: id, attachments: ['screenshot', 'replay'] }).success).toBe(true);
    expect(reportGrantRequestSchema.safeParse({ clientSubmissionId: id, attachments: [] }).success).toBe(true);
  });

  it('rejects a bad id, an unknown kind, three kinds and an empty or oversized token', () => {
    expect(reportGrantRequestSchema.safeParse({ clientSubmissionId: 'nope', attachments: [] }).success).toBe(false);
    expect(reportGrantRequestSchema.safeParse({ clientSubmissionId: id, attachments: ['video'] }).success).toBe(false);
    expect(reportGrantRequestSchema.safeParse({ clientSubmissionId: id, attachments: ['screenshot', 'replay', 'screenshot'] }).success).toBe(false);
    expect(reportGrantRequestSchema.safeParse({ turnstileToken: '', clientSubmissionId: id, attachments: [] }).success).toBe(false);
    expect(reportGrantRequestSchema.safeParse({ turnstileToken: 'a'.repeat(2049), clientSubmissionId: id, attachments: [] }).success).toBe(false);
    expect(reportGrantRequestSchema.safeParse({ clientSubmissionId: id }).success).toBe(false);
  });
});

describe('reportGrantSchema', () => {
  it('accepts a grant with optional tickets', () => {
    expect(reportGrantSchema.safeParse({ grant: 'g', tickets: {} }).success).toBe(true);
    expect(reportGrantSchema.safeParse({ grant: 'g', tickets: { screenshot: 't', replay: 'r' } }).success).toBe(true);
    expect(reportGrantSchema.safeParse({ tickets: {} }).success).toBe(false);
  });
});

describe('contextSnapshotSchema', () => {
  it('accepts a replayRef', () => {
    const ctx = {
      url: 'https://x.test/',
      title: 't',
      userAgent: 'ua',
      viewport: { width: 800, height: 600 },
      language: 'en',
      console: [],
      replayRef: 'replays/demo/abc.json'
    };
    expect(contextSnapshotSchema.parse(ctx).replayRef).toBe('replays/demo/abc.json');
  });

  it('accepts the screenshot statuses and rejects unknown ones', () => {
    const ctx = { ...validPayload.context, console: [] };
    for (const status of ['ok', 'capture_failed', 'too_large', 'upload_failed']) {
      expect(contextSnapshotSchema.parse({ ...ctx, screenshotStatus: status }).screenshotStatus).toBe(status);
    }
    expect(contextSnapshotSchema.safeParse({ ...ctx, screenshotStatus: 'lost' }).success).toBe(false);
  });

  it('rejects an over-long replayRef', () => {
    const ctx = {
      url: 'https://x.test/', title: 't', userAgent: 'ua',
      viewport: { width: 800, height: 600 }, language: 'en', console: [],
      replayRef: 'x'.repeat(301)
    };
    expect(contextSnapshotSchema.safeParse(ctx).success).toBe(false);
  });
});

describe('distilledReportSchema', () => {
  it('accepts a valid distilled report', () => {
    const report = {
      title: 'Checkout button does nothing',
      category: 'bug',
      severity: 'high',
      summary: 'Tester could not complete purchase',
      suggested_cause: 'TypeError in submit handler',
      steps: ['Clicked checkout', 'Nothing happened']
    };
    expect(distilledReportSchema.safeParse(report).success).toBe(true);
  });

  it('rejects an unknown category', () => {
    const report = {
      title: 'x',
      category: 'nonsense',
      severity: 'high',
      summary: 'y',
      steps: []
    };
    expect(distilledReportSchema.safeParse(report).success).toBe(false);
  });
});

describe('widgetThemeSchema wording', () => {
  it('rejects a whitespace-only title and trims wording', () => {
    expect(widgetThemeSchema.safeParse({ ...defaultWidgetTheme, title: '   ' }).success).toBe(false);
    expect(widgetThemeSchema.safeParse({ ...defaultWidgetTheme, buttonLabel: ' ' }).success).toBe(false);
    const parsed = widgetThemeSchema.parse({ ...defaultWidgetTheme, title: '  Report a bug  ', placeholder: ' Tell us ', welcomeMessage: ' Hi ', buttonLabel: ' Go ' });
    expect([parsed.title, parsed.placeholder, parsed.welcomeMessage, parsed.buttonLabel]).toEqual(['Report a bug', 'Tell us', 'Hi', 'Go']);
  });
});

describe('reporterContactSchema', () => {
  const contact = { email: 'ada@example.com', consent: true, consentVersion: REPORTER_CONSENT_VERSION };

  it('accepts a valid reporter on the submit payload', () => {
    const parsed = submitPayloadSchema.parse({ ...validPayload, reporter: contact });
    expect(parsed.reporter).toEqual(contact);
  });

  it('drops an invalid reporter block instead of refusing the report', () => {
    for (const reporter of [{ ...contact, email: 'not-an-email' }, { ...contact, consent: false }, { ...contact, name: 'Ada' }, 'ada@example.com']) {
      const parsed = submitPayloadSchema.safeParse({ ...validPayload, reporter });
      expect(parsed.success).toBe(true);
      expect(parsed.success && parsed.data.reporter).toBeUndefined();
    }
  });

  it('keeps the reporter optional', () => {
    expect(submitPayloadSchema.parse(validPayload).reporter).toBeUndefined();
  });

  it('trims and lowercases the address', () => {
    expect(reporterContactSchema.parse({ ...contact, email: '  Ada@Example.COM ' }).email).toBe('ada@example.com');
  });

  it('rejects missing consent, consent false, a wrong version and extra keys', () => {
    expect(reporterContactSchema.safeParse({ email: contact.email, consentVersion: 1 }).success).toBe(false);
    expect(reporterContactSchema.safeParse({ ...contact, consent: false }).success).toBe(false);
    expect(reporterContactSchema.safeParse({ ...contact, consentVersion: 2 }).success).toBe(false);
    expect(reporterContactSchema.safeParse({ ...contact, name: 'Ada' }).success).toBe(false);
  });

  it('rejects an invalid address and one longer than 254 characters', () => {
    expect(reporterContactSchema.safeParse({ ...contact, email: 'not-an-email' }).success).toBe(false);
    const long = `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(58)}.com`;
    expect(long).toHaveLength(255);
    expect(reporterContactSchema.safeParse({ ...contact, email: long }).success).toBe(false);
  });
});
