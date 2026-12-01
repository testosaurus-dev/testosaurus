import { describe, expect, it } from 'vitest';
import { consoleAuthStyles } from './console-auth-styles';
import { consoleConnectStyles } from './console-connect-styles';

describe('the approval origin line styles', () => {
  it('keeps each segment between the separators on one line, except a long device name', () => {
    expect(consoleConnectStyles).toMatch(/\.cxn-origin-part \{ white-space: nowrap; \}/);
    expect(consoleConnectStyles).toMatch(/\.cxn-origin-device \{ white-space: normal; \}/);
  });
});

describe('the unverified sign-in link styles', () => {
  it('is a flex box at every width and puts the underline on its label, which is an inline block', () => {
    expect(consoleAuthStyles).toMatch(/\.cxl-form \.cxl-send-link \{[^}]*display: inline-flex/);
    expect(consoleAuthStyles).toMatch(/\.cxl-form \.cxl-send-link \.ui-btn-label \{ text-decoration: inherit; \}/);
  });
});
