import { describe, expect, it } from 'vitest';
import { InvalidProjectSettingsError, parseProjectSettings } from './project-settings';

describe('parseProjectSettings', () => {
  it('returns an empty patch for an empty body', () => {
    expect(parseProjectSettings({})).toEqual({});
  });

  it('trims and includes the name', () => {
    expect(parseProjectSettings({ name: '  Demo  ' })).toEqual({ name: 'Demo' });
  });

  it('rejects a blank name', () => {
    expect(() => parseProjectSettings({ name: '   ' })).toThrow(InvalidProjectSettingsError);
  });

  it('includes the archived flag', () => {
    expect(parseProjectSettings({ archived: true })).toEqual({ archived: true });
  });

  it('rejects a non-boolean archived value', () => {
    expect(() => parseProjectSettings({ archived: 'yes' })).toThrow(InvalidProjectSettingsError);
  });

  it('includes the showBranding flag', () => {
    expect(parseProjectSettings({ showBranding: false })).toEqual({ showBranding: false });
  });

  it('rejects a non-boolean showBranding value', () => {
    expect(() => parseProjectSettings({ showBranding: 'no' })).toThrow(InvalidProjectSettingsError);
  });

  it('includes both turnstile keys when provided together', () => {
    expect(parseProjectSettings({ turnstileSiteKey: '0x4AAAAAAABkMYinukE8nzYS', turnstileSecret: 'sec' })).toEqual({
      turnstileSiteKey: '0x4AAAAAAABkMYinukE8nzYS',
      turnstileSecret: 'sec'
    });
  });

  it('accepts the Cloudflare 1x test sitekey', () => {
    expect(parseProjectSettings({ turnstileSiteKey: '1x00000000000000000000AA', turnstileSecret: '1x0000000000000000000000000000000AA' })).toEqual({
      turnstileSiteKey: '1x00000000000000000000AA',
      turnstileSecret: '1x0000000000000000000000000000000AA'
    });
  });

  it('rejects a path-like or malformed sitekey as not a Turnstile sitekey', () => {
    for (const siteKey of ['../../d1/database/x', '0x4AAAAAAABkMYinukE8nzYS/../../d1', 'sk', '0x4AAAA AAABkMYinukE8nzYS', '9x00000000000000000000AA']) {
      expect(() => parseProjectSettings({ turnstileSiteKey: siteKey, turnstileSecret: 'sec' }))
        .toThrow(new InvalidProjectSettingsError('turnstileSiteKey is not a valid Turnstile sitekey'));
    }
  });

  it('rejects turnstile keys provided without their pair', () => {
    expect(() => parseProjectSettings({ turnstileSiteKey: 'sk' })).toThrow(InvalidProjectSettingsError);
    expect(() => parseProjectSettings({ turnstileSecret: 'sec' })).toThrow(InvalidProjectSettingsError);
  });

  it('rejects empty turnstile keys', () => {
    expect(() => parseProjectSettings({ turnstileSiteKey: ' ', turnstileSecret: 'sec' })).toThrow(InvalidProjectSettingsError);
  });

  it('splits, trims, and filters domains', () => {
    expect(parseProjectSettings({ domains: ' a.com , b.com, ' })).toEqual({ domains: ['a.com', 'b.com'] });
  });

  it('normalizes domains to bare lowercase hostnames and dedupes', () => {
    expect(parseProjectSettings({ domains: 'https://Foo.Example.com/some/path, Bar.com, foo.example.com' }))
      .toEqual({ domains: ['foo.example.com', 'bar.com'] });
  });

  it('strips ports, paths, userinfo and trailing dots so only hosts are stored', () => {
    expect(parseProjectSettings({ domains: 'https://App.Example.com:8443/x, localhost:3000' })).toEqual({ domains: ['app.example.com', 'localhost'] });
    expect(parseProjectSettings({ domains: 'http://LocalHost:3000/x, App.Example.com., *' })).toEqual({ domains: ['localhost', 'app.example.com', '*'] });
  });

  it('rejects an invalid entry with a message that names it', () => {
    for (const bad of ['not a host!', 'http://', 'exa mple.com']) {
      expect(() => parseProjectSettings({ domains: `app.example.com, ${bad}` })).toThrow(InvalidProjectSettingsError);
      expect(() => parseProjectSettings({ domains: `app.example.com, ${bad}` })).toThrow(`"${bad}"`);
    }
  });

  it('caps a project at 20 domains', () => {
    const twenty = Array.from({ length: 20 }, (_, index) => `h${index}.example.com`).join(', ');
    expect(parseProjectSettings({ domains: twenty }).domains).toHaveLength(20);
    expect(() => parseProjectSettings({ domains: `${twenty}, h20.example.com` })).toThrow('20 domains');
  });

  it('rejects domains that are all blank', () => {
    expect(() => parseProjectSettings({ domains: ' , ' })).toThrow(InvalidProjectSettingsError);
  });

  it('rejects a non-string domains value', () => {
    expect(() => parseProjectSettings({ domains: 42 })).toThrow(InvalidProjectSettingsError);
  });

  it('accepts a turnstileMode of invisible or managed', () => {
    expect(parseProjectSettings({ turnstileMode: 'invisible' })).toEqual({ turnstileMode: 'invisible' });
    expect(parseProjectSettings({ turnstileMode: 'managed' })).toEqual({ turnstileMode: 'managed' });
  });

  it('rejects an invalid turnstileMode', () => {
    expect(() => parseProjectSettings({ turnstileMode: 'interactive' })).toThrow(InvalidProjectSettingsError);
    expect(() => parseProjectSettings({ turnstileMode: 1 })).toThrow(InvalidProjectSettingsError);
    expect(() => parseProjectSettings({ turnstileMode: null })).toThrow(InvalidProjectSettingsError);
  });

  it('rejects turnstileMode combined with BYOK turnstile keys', () => {
    expect(() => parseProjectSettings({ turnstileSiteKey: '0x4AAAAAAABkMYinukE8nzYS', turnstileSecret: 'sec', turnstileMode: 'managed' }))
      .toThrow(InvalidProjectSettingsError);
    expect(() => parseProjectSettings({ turnstileSiteKey: '0x4AAAAAAABkMYinukE8nzYS', turnstileSecret: 'sec', turnstileMode: 'managed' }))
      .toThrow('turnstileMode cannot be combined with BYOK turnstile keys');
  });

  it('passes a valid partial widgetTheme through parsed', () => {
    expect(parseProjectSettings({ widgetTheme: { position: 'bottom-left', accentColor: '#ff0000' } }))
      .toEqual({ widgetTheme: { position: 'bottom-left', accentColor: '#ff0000' } });
  });

  it('rejects an invalid widgetTheme with a prefixed message', () => {
    expect(() => parseProjectSettings({ widgetTheme: { accentColor: 'red' } })).toThrow(InvalidProjectSettingsError);
    expect(() => parseProjectSettings({ widgetTheme: { accentColor: 'red' } })).toThrow(/^widgetTheme: /);
  });

  it('rejects a widgetTheme tag id that is not a slug', () => {
    expect(() => parseProjectSettings({ widgetTheme: { tags: [{ id: 'Bug!', label: 'Bug' }] } })).toThrow(InvalidProjectSettingsError);
  });

  it('rejects more than six widgetTheme tags', () => {
    const tags = Array.from({ length: 7 }, (_, i) => ({ id: `tag-${i}`, label: `Tag ${i}` }));
    expect(() => parseProjectSettings({ widgetTheme: { tags } })).toThrow(InvalidProjectSettingsError);
  });

  it('rejects a non-object widgetTheme', () => {
    expect(() => parseProjectSettings({ widgetTheme: 'dark' })).toThrow(InvalidProjectSettingsError);
    expect(() => parseProjectSettings({ widgetTheme: 7 })).toThrow(InvalidProjectSettingsError);
  });

  describe('aiSettings', () => {
    it('accepts a catalog model id for default and vision', () => {
      expect(parseProjectSettings({ aiSettings: { default: 'openai/gpt-4o-mini', vision: 'google/gemini-2.5-flash' } })).toEqual({
        aiSettings: { default: 'openai/gpt-4o-mini', vision: 'google/gemini-2.5-flash' }
      });
    });

    it('clears to the server default on null and trims ids', () => {
      expect(parseProjectSettings({ aiSettings: { default: null } })).toEqual({ aiSettings: { default: null } });
      expect(parseProjectSettings({ aiSettings: null })).toEqual({ aiSettings: null });
      expect(parseProjectSettings({ aiSettings: { default: ' openai/gpt-4o-mini ' } })).toEqual({
        aiSettings: { default: 'openai/gpt-4o-mini' }
      });
    });

    it('rejects model ids missing from the catalog', () => {
      expect(() => parseProjectSettings({ aiSettings: { default: 'acme/retired-model' } })).toThrow(InvalidProjectSettingsError);
      expect(() => parseProjectSettings({ aiSettings: { vision: 42 } })).toThrow(/aiSettings.vision/);
    });

    it('accepts kebab-case unique roles with catalog models', () => {
      expect(
        parseProjectSettings({
          aiSettings: {
            roles: [
              { slug: 'bug-investigator', label: 'Bug investigator', model: 'google/gemini-2.5-flash' },
              { slug: 'idea-synthesizer', label: 'Idea synthesizer', model: 'openai/gpt-4o-mini' }
            ]
          }
        })
      ).toEqual({
        aiSettings: {
          roles: [
            { slug: 'bug-investigator', label: 'Bug investigator', model: 'google/gemini-2.5-flash' },
            { slug: 'idea-synthesizer', label: 'Idea synthesizer', model: 'openai/gpt-4o-mini' }
          ]
        }
      });
    });

    it('rejects malformed roles', () => {
      expect(() => parseProjectSettings({ aiSettings: { roles: [{ slug: 'Bug!', label: 'B', model: 'openai/gpt-4o-mini' }] } }))
        .toThrow(/slug/);
      expect(() => parseProjectSettings({ aiSettings: { roles: [{ slug: 'a', label: 'A', model: 'openai/gpt-4o-mini' }, { slug: 'a', label: 'A2', model: 'openai/gpt-4o-mini' }] } }))
        .toThrow(/duplicated/);
      expect(() => parseProjectSettings({ aiSettings: { roles: [{ slug: 'a', label: '', model: 'openai/gpt-4o-mini' }] } }))
        .toThrow(/label/);
      expect(() => parseProjectSettings({ aiSettings: { roles: [{ slug: 'a', label: 'A', model: 'acme/retired-model' }] } }))
        .toThrow(/model/);
      expect(() => parseProjectSettings({ aiSettings: { roles: [{ slug: 'a', label: 'A', model: 'openai/gpt-4o-mini', extra: 1 }] } }))
        .toThrow(/unknown key/);
      expect(() => parseProjectSettings({ aiSettings: { roles: 'all' } })).toThrow(/roles must be an array/);
    });

    it('accepts categories mapped to role slugs and rejects unknown ones', () => {
      const aiSettings = {
        roles: [{ slug: 'bug-investigator', label: 'Bug investigator', model: 'openai/gpt-4o-mini' }],
        categories: { bug: 'bug-investigator', idea: null }
      };
      expect(parseProjectSettings({ aiSettings })).toEqual({
        aiSettings: {
          roles: aiSettings.roles,
          categories: { bug: 'bug-investigator' }
        }
      });
      expect(() => parseProjectSettings({ aiSettings: { categories: { bug: 'no-such-role' } } })).toThrow(/role slug/);
      expect(() => parseProjectSettings({ aiSettings: { categories: { spam: 'x' } } })).toThrow(/unknown category/);
      expect(() => parseProjectSettings({ aiSettings: { roles: [], categories: { bug: 'bug-investigator' } } })).toThrow(/role slug/);
    });

    it('rejects unknown aiSettings keys and non-object payloads', () => {
      expect(() => parseProjectSettings({ aiSettings: { provider: 'vercel' } })).toThrow(/unknown key/);
      expect(() => parseProjectSettings({ aiSettings: 'openai/gpt-4o-mini' })).toThrow(/must be an object/);
      expect(() => parseProjectSettings({ aiSettings: 42 })).toThrow(/must be an object/);
    });

    describe('coding role allowedPaths', () => {
      const codingRole = (allowedPaths: unknown) => ({
        roles: [{ slug: 'fixer', label: 'Fixer', model: 'alibaba/qwen-3-14b', kind: 'coding', coding: { baseBranch: 'main', allowedPaths, testCommands: ['npm test'], maxRunMicros: 1_000_000, maxMonthlyMicros: 10_000_000 } }]
      });
      const savedPaths = (allowedPaths: unknown): string[] | undefined => parseProjectSettings({ aiSettings: codingRole(allowedPaths) }).aiSettings?.roles?.[0].coding?.allowedPaths;

      it('normalises a trailing /** or /* to the bare directory', () => {
        expect(savedPaths(['src/**'])).toEqual(['src']);
        expect(savedPaths(['src/checkout/*'])).toEqual(['src/checkout']);
        expect(savedPaths(['src/**/*'])).toEqual(['src']);
        expect(savedPaths(['src/**', 'src', 'lib/utils.ts'])).toEqual(['src', 'lib/utils.ts']);
      });

      it('rejects entries that still hold glob characters', () => {
        for (const entry of ['src/*.ts', 'src/**/test', '*', '**', 'src/[ab]', 'src/{a,b}', 'src/file?.ts']) {
          expect(() => parseProjectSettings({ aiSettings: codingRole([entry]) })).toThrow('allowedPaths entries are file or directory prefixes like src/checkout; glob patterns are not supported');
        }
      });

      it('rejects a glob as an InvalidProjectSettingsError', () => {
        expect(() => parseProjectSettings({ aiSettings: codingRole(['src/*.ts']) })).toThrow(InvalidProjectSettingsError);
      });

      it('keeps rejecting unsafe paths with the safe path message', () => {
        expect(() => parseProjectSettings({ aiSettings: codingRole(['../escape']) })).toThrow(/safe relative paths/);
        expect(() => parseProjectSettings({ aiSettings: codingRole(['.github/workflows']) })).toThrow(/safe relative paths/);
      });
    });

    it('rejects distillProvider as an unknown setting', () => {
      expect(() => parseProjectSettings({ distillProvider: 'kimi' })).toThrow(/unknown setting "distillProvider"/);
    });
  });
});
