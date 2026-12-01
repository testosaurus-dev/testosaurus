import { describe, expect, it } from 'vitest';
import { consoleSetupStyles } from './console-setup-styles';

describe('the setup checklist styles', () => {
  it('lays each line out as a marker, a text and a trailing status so the marker never sits alone', () => {
    expect(consoleSetupStyles).toMatch(/\.cxp-item:not\(\.cxp-next\) \{[^}]*display: grid;[^}]*grid-template-columns: 1\.5ch minmax\(0, 1fr\) auto;/);
  });

  it('keeps the header in one piece and wraps it as a whole', () => {
    expect(consoleSetupStyles).toMatch(/\.cxp-checklist-head \{[^}]*flex-wrap: wrap;/);
    expect(consoleSetupStyles).toMatch(/\.cxp-checklist-head > span \{ white-space: nowrap; \}/);
    expect(consoleSetupStyles).not.toMatch(/\.cxp-checklist-head \{ flex-direction: column/);
  });
});
