// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mountDirect, shutdown } from './console-test-kit';

afterEach(async () => {
  vi.doUnmock('./console-menus');
  vi.doUnmock('./console-topbar');
  vi.doUnmock('./search-palette');
  await shutdown();
});

describe('console shell: building the frame never rejects', () => {
  it('falls back to the failed shell when a menu cannot be built', async () => {
    vi.doMock('./console-menus', async (importOriginal) => ({
      ...(await importOriginal<typeof import('./console-menus')>()),
      createAccountMenu: () => {
        throw new Error('menu failed');
      }
    }));
    const harness = await mountDirect('?ui=console');
    expect(harness.root.querySelector('.cx-fallback')).not.toBeNull();
    expect(harness.root.textContent).toContain("Couldn't load the console.");
    expect(harness.root.querySelector('.cx-shell:not(.cx-fallback)')).toBeNull();
    expect(harness.restarts).toBe(0);
    expect(harness.authErrors).toBe(0);
  });

  it('falls back to the failed shell when the top bar cannot be built', async () => {
    vi.doMock('./console-topbar', async (importOriginal) => ({
      ...(await importOriginal<typeof import('./console-topbar')>()),
      buildTopbar: () => {
        throw new Error('top bar failed');
      }
    }));
    const harness = await mountDirect('?ui=console');
    expect(harness.root.querySelector('.cx-fallback')).not.toBeNull();
    expect(harness.restarts).toBe(0);
  });

  it('falls back to the failed shell when the palette cannot be built', async () => {
    vi.doMock('./search-palette', async (importOriginal) => ({
      ...(await importOriginal<typeof import('./search-palette')>()),
      createSearchPalette: () => {
        throw new Error('palette failed');
      }
    }));
    const harness = await mountDirect('?ui=console');
    expect(harness.root.querySelector('.cx-fallback')).not.toBeNull();
    expect(harness.root.textContent).toContain("Couldn't load the console.");
  });
});
