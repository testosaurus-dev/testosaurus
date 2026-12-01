import { describe, expect, it } from 'vitest';
import { consoleAppSettingsStyles } from './console-app-settings-styles';
import { consoleStyles } from './console-styles';

describe('settings layout between the phone and the wide desktop', () => {
  it('narrows the settings sidebar and lets its eyebrow wrap between 641 and 860 px', () => {
    const block = consoleStyles.match(/@media \(min-width: 641px\) and \(max-width: 860px\) \{([\s\S]*?)\n\}/);
    expect(block).not.toBeNull();
    expect(block![1]).toMatch(/\.cx-settings \{ grid-template-columns: 168px minmax\(0, 1fr\); column-gap: var\(--sp-5\); \}/);
    expect(block![1]).toMatch(/\.cx-subnav \.cx-subnav-eyebrow \{[^}]*white-space: normal/);
    expect(consoleStyles).toMatch(/\.cx-settings \{ display: grid; grid-template-columns: 220px/);
  });

  it('stacks the app token table by its own width so its actions keep their padding', () => {
    expect(consoleAppSettingsStyles).toMatch(/\.cxa-install-table \.cxk-table-wrap \{ container-type: inline-size; \}/);
    const block = consoleAppSettingsStyles.match(/@container \(max-width: 599px\) \{([\s\S]*?)\n\}/);
    expect(block).not.toBeNull();
    expect(block![1]).toMatch(/\.cxa-install-table \.cxk-table tr \{[^}]*padding: var\(--sp-3\) var\(--sp-4\)/);
    expect(block![1]).toMatch(/td\.cxk-end \{ justify-content: flex-end; \}/);
  });
});
