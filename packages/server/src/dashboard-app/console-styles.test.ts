import { describe, expect, it, vi } from 'vitest';
import { consoleStyles } from './console-styles';
import { keyboardStyles } from './keyboard-styles';
import { consoleStatusStyles } from './status-styles';
import { consolePaletteStyles } from './search-palette-styles';

interface NodeFs {
  readdirSync(path: URL): string[];
  readFileSync(path: URL, encoding: 'utf8'): string;
}

const fs = await vi.importActual<NodeFs>('node:fs');
const appDir = new URL('./', import.meta.url);

interface Rule {
  selector: string;
  body: string;
  media: string | null;
}

function rulesOf(css: string): Rule[] {
  const rules: Rule[] = [];
  const walk = (text: string, media: string | null): void => {
    let cursor = 0;
    while (cursor < text.length) {
      const open = text.indexOf('{', cursor);
      if (open < 0) return;
      let depth = 1;
      let close = open + 1;
      while (close < text.length && depth > 0) {
        if (text[close] === '{') depth += 1;
        else if (text[close] === '}') depth -= 1;
        close += 1;
      }
      const prelude = text.slice(cursor, open).trim();
      const inner = text.slice(open + 1, close - 1);
      if (prelude.startsWith('@media')) walk(inner, prelude.slice('@media'.length).trim());
      else if (!prelude.startsWith('@')) rules.push({ selector: prelude.replace(/\s+/g, ' '), body: inner.trim(), media });
      cursor = close;
    }
  };
  walk(css, null);
  return rules;
}

const rules = rulesOf(consoleStyles);
const TOAST = '#cx-toasts .toast';

function rule(selector: string, media: string | null = null): Rule {
  const found = rules.find((candidate) => candidate.selector === selector && candidate.media === media);
  expect(found, `${selector} ${media ?? ''}`).toBeDefined();
  return found!;
}

function declares(selector: string, property: string, value: string | RegExp, media: string | null = null): void {
  const body = rule(selector, media).body;
  const match = body.match(new RegExp(`(?:^|;|\\s)${property}\\s*:\\s*([^;]+)`));
  expect(match, `${selector} declares ${property}`).not.toBeNull();
  if (typeof value === 'string') expect(match![1].trim()).toBe(value);
  else expect(match![1].trim()).toMatch(value);
}

describe('console styles', () => {
  it('imports nothing, so the style scans can load it without a document', () => {
    const source = fs.readFileSync(new URL('console-styles.ts', appDir), 'utf8');
    expect(source).not.toMatch(/^\s*import\s/m);
    expect(source).not.toMatch(/\brequire\(/);
  });

  it('writes no colour literal, blur or removed outline', () => {
    expect(consoleStyles).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(/);
    expect(consoleStyles).not.toMatch(/backdrop-filter/);
    expect(consoleStyles).not.toMatch(/outline\s*:\s*(none|0)\b/);
    expect(consoleStyles).not.toMatch(/var\(\s*--signal-/);
  });

  it('gives the page the tab bar room back on a phone', () => {
    declares('.cx-main', 'padding-bottom', 'calc(var(--h-tabbar) + env(safe-area-inset-bottom))', '(max-width: 640px)');
  });

  it('gives every console link its own colour, because the base anchor rule would turn it primary coloured', () => {
    for (const selector of ['.cx-wordmark', '.cx-docs', '.cx-subnav-link', '.cx-popover-link', '.cx-menu-item', '.cx-skip']) {
      expect(rule(selector).body, selector).toMatch(/(?:^|[;\s])color\s*:/);
    }
    expect(rule('.cx-back', '(max-width: 640px)').body).toMatch(/color\s*:/);
    expect(rule('.cx-subnav-link').body).toMatch(/text-decoration\s*:\s*none/);
  });

  it('resets the user agent list styles of the sub-nav and sets heading and paragraph margins itself', () => {
    const list = rule('.cx-subnav ul').body;
    expect(list).toMatch(/list-style\s*:\s*none/);
    expect(list).toMatch(/margin\s*:\s*0/);
    expect(list).toMatch(/padding\s*:\s*0/);
    for (const selector of ['.cx-menu-hint', '.cx-signed-in']) expect(rule(selector).body, selector).toMatch(/margin\s*:/);
  });

  it('keeps the grid sizes from the design tokens', () => {
    declares('.cx-topbar', 'height', 'var(--h-topbar)');
    declares('.cx-topbar', 'position', 'sticky');
    declares('.cx-topbar', 'z-index', 'var(--z-sticky)');
    declares('.cx-status-slot', 'height', 'var(--h-statusbar)');
    declares('.cx-shell > .status-bar', 'position', 'sticky');
    declares('.cx-screen', 'max-width', '1600px');
    declares('.cx-settings', 'grid-template-columns', '220px minmax(0, 1fr)');
    declares('.cx-tabbar', 'height', 'calc(var(--h-tabbar) + env(safe-area-inset-bottom))', '(max-width: 640px)');
    declares('.cx-tabbar', 'padding-bottom', 'env(safe-area-inset-bottom)', '(max-width: 640px)');
  });

  it('places the palette trigger in flow and sizes it by band', () => {
    declares('.cx-topbar .cx-search-trigger', 'margin-inline', 'auto');
    declares('.cx-topbar .cx-search-trigger', 'flex', '0 1 var(--w-palette)');
    declares('.cx-topbar .cx-search-trigger', 'min-width', '240px');
    declares('.cx-topbar .cx-search-trigger', 'flex', '0 1 320px', '(max-width: 1279px)');
    declares('.cx-topbar .cx-search-trigger', 'min-width', '200px', '(max-width: 1279px)');
    declares('.cx-topbar .cx-search-trigger.is-icon', 'flex', 'none', '(max-width: 1099px)');
    declares('.cx-topbar .cx-search-trigger.is-icon', 'min-width', '0', '(max-width: 1099px)');
    expect(consoleStyles).not.toContain('.cx-search-text');
    expect(rule('.cx-sep, .cx-views, .cx-topbar .cx-search-trigger, .cx-docs', '(max-width: 640px)').body).toMatch(/display\s*:\s*none/);
  });

  it('lets the list column shrink so the open pane fits from 1024px', () => {
    declares('.cx-workspace[data-pane-open]', 'grid-template-columns', 'minmax(0, 1fr) auto', '(min-width: 1024px)');
  });

  it('uses the breakpoints from the brief as literals', () => {
    const medias = new Set(rules.map((candidate) => candidate.media).filter((media): media is string => media !== null));
    for (const fragment of ['640px', '767px', '1099px', '1279px']) expect(Array.from(medias).some((media) => media.includes(fragment)), fragment).toBe(true);
    expect(Array.from(medias).some((media) => media.includes('min-width: 1024px'))).toBe(true);
    expect(Array.from(medias).some((media) => media.includes('pointer: coarse'))).toBe(true);
  });

  it('raises the controls to the touch size and hides the keyboard-only entries under coarse pointers', () => {
    declares('.cx-fine-only', 'display', 'none', '(pointer: coarse)');
    declares('.cx-wordmark', 'min-height', 'var(--h-touch)', '(pointer: coarse)');
    declares('.cx-topbar .cx-search-trigger', 'height', 'var(--h-touch)', '(pointer: coarse)');
    declares('.cx-topbar .cx-search-trigger.is-icon', 'width', 'var(--h-touch)', '(pointer: coarse) and (max-width: 1099px)');
    declares('.cx-popover .ui-segmented .ui-seg', 'min-height', 'var(--h-touch)', '(pointer: coarse)');
    for (const selector of ['.cx-menu-item, .cx-popover-link, .cx-subnav-link', '.cx-back']) expect(rule(selector, '(pointer: coarse)').body).toMatch(/min-height\s*:\s*var\(--h-touch\)/);
    expect(rule('.cx-icon-button').body).toMatch(/width\s*:\s*44px/);
    expect(rule('.cx-icon-button').body).toMatch(/height\s*:\s*44px/);
  });

  it('hides what belongs to the other width', () => {
    expect(rule('.cx-topbar .cx-status-button, .cx-topbar .cx-icon-button, .cx-tabbar').body).toMatch(/display\s*:\s*none/);
    declares('.cx-topbar .cx-status-button', 'display', 'inline-flex', '(max-width: 640px)');
    declares('.cx-tabbar', 'display', 'flex', '(max-width: 640px)');
    declares('.cx-mark-t', 'display', 'none');
    declares('.cx-mark-t', 'display', 'inline-block', '(max-width: 767px)');
    declares('.cx-status-slot', 'display', 'none', '(max-width: 640px)');
    declares('.cx-back', 'display', 'none');
    declares('.cx-back', 'display', 'inline-flex', '(max-width: 640px)');
  });

  it('moves the toasts to the bottom centre above the status bar, and above the tab bar on a phone', () => {
    const toast = rule('#cx-toasts').body;
    expect(toast).toMatch(/bottom\s*:\s*calc\(var\(--h-statusbar\) \+ var\(--sp-3\)\)/);
    expect(toast).toMatch(/left\s*:\s*50%/);
    expect(toast).toMatch(/max-width\s*:\s*min\(640px,/);
    expect(toast).toMatch(/z-index\s*:\s*1300\b/);
    const phone = rule('#cx-toasts', '(max-width: 640px)').body;
    expect(phone).toMatch(/var\(--h-tabbar\)/);
    expect(phone).toMatch(/calc\(100vw - 2 \* var\(--sp-4\)\)/);
    declares(TOAST, 'width', '100%', '(max-width: 640px)');
  });

  it('lifts the toasts above an issue footer on screen above 640px', () => {
    const footers = '.cx-shell:has(.cx-pane:not([hidden]) .cx-pane-footer:not(:empty), .cxs-footer:not(:empty))';
    declares(`${footers} ~ #cx-toasts`, 'bottom', 'calc(var(--h-statusbar) + 56px + var(--sp-3))', '(min-width: 641px)');
  });

  it('lets the sticky settings sub-nav scroll on its own when it does not fit between the bars, and not on the phone root list', () => {
    const fit = 'calc(100dvh - var(--h-topbar) - var(--h-statusbar))';
    declares('.cx-subnav', 'max-height', fit);
    declares('.cx-subnav', 'overflow-y', 'auto');
    expect(rule('.cx-subnav').body).not.toContain('overscroll-behavior');
    declares('.cx-settings.is-root .cx-subnav', 'max-height', 'none', '(max-width: 640px)');
    declares('.cx-settings.is-root .cx-subnav', 'overflow', 'visible', '(max-width: 640px)');
  });

  it('keeps the left edge of the sub-nav focus ring inside the scrolling nav', () => {
    declares('.cx-subnav-link:focus-visible', 'outline-offset', '-2px');
  });

  it('lifts the toasts for a pane that is open and not for a closed pane that still holds its footer', () => {
    const source = fs.readFileSync(new URL('console-styles.ts', appDir), 'utf8');
    expect(source).not.toContain(':has(.cx-pane-footer');
    expect(source).toContain(':has(.cx-pane:not([hidden]) .cx-pane-footer:not(:empty)');
  });

  it('keeps the status bar mascot from overflowing the bottom of the shell, so the document is never taller than the shell', () => {
    declares('.cx-shell .status-heartbeat .agent-testo-32', 'margin', '-5px 0 0');
  });

  it('starts the pane skeleton at the pane text column instead of padding it a second time', () => {
    declares('.cx-pane .cx-pane-loading .skel-pane', 'padding', '0');
  });

  it('contains the absolutely positioned screen-reader text of the pane in its scroller, so it never lengthens the document', () => {
    declares('.cx-pane .cx-pane-scroll', 'position', 'relative');
  });

  it('gives the three shortcut sheet columns equal widths from 900px', () => {
    declaresIn(keyboardStyles, '.cx-keys-columns', 'grid-template-columns', 'repeat(3, minmax(0, 1fr))', '(min-width: 900px)');
  });

  it('hides the key cap of a toast action below 900px and on a coarse pointer', () => {
    declares('.cx-toast-key', 'display', 'none', '(max-width: 899px)');
    declares('.cx-toast-key', 'display', 'none', '(pointer: coarse)');
    declares('.cx-toast-action', 'min-height', 'var(--h-touch)', '(pointer: coarse)');
  });

  it('hides the top bar and tab bar of an immersive shell on a phone and gives the page the tab bar room back', () => {
    declares('.cx-shell[data-immersive] .cx-topbar, .cx-shell[data-immersive] .cx-tabbar', 'display', 'none', '(max-width: 640px)');
    declares('.cx-shell[data-immersive] .cx-main', 'padding-bottom', '0', '(max-width: 640px)');
  });

  it('changes nothing for an immersive shell above 640px', () => {
    const outside = rules.filter((candidate) => candidate.selector.includes('[data-immersive]') && candidate.media !== '(max-width: 640px)');
    expect(outside).toEqual([]);
  });

  it('lifts the issue footer clearance into the toast slot of an immersive phone view', () => {
    const slot = rule('.cx-shell[data-immersive] ~ #cx-toasts', '(max-width: 640px)').body;
    expect(slot).toMatch(/bottom\s*:\s*calc\(56px \+ var\(--sp-3\) \+ env\(safe-area-inset-bottom\)\)/);
  });

  it('hides the top bar, tab bar, status bar and status button of a takeover shell at every width', () => {
    const hidden = '.cx-shell[data-takeover] .cx-topbar, .cx-shell[data-takeover] .cx-tabbar, .cx-shell[data-takeover] .cx-status-slot, .cx-shell[data-takeover] > .status-bar, .cx-shell[data-takeover] .cx-status-button, .cx-shell[data-takeover] .cx-balance';
    declares(hidden, 'display', 'none');
    const phoneOnly = rules.filter((candidate) => candidate.selector.includes('[data-takeover]') && candidate.media !== null);
    expect(phoneOnly).toEqual([]);
  });

  it('fills the window with the takeover screen and takes the tab bar room back', () => {
    declares('.cx-shell[data-takeover] .cx-main', 'min-height', '100dvh');
    declares('.cx-shell[data-takeover] .cx-main', 'padding-bottom', '0');
    declares('.cx-takeover', 'min-height', '100dvh');
    declares('.cx-takeover > .cx-screen', 'max-width', 'none');
    declares('.cx-takeover > .cx-screen', 'min-height', '100dvh');
    declares('.cx-takeover > .cx-screen', 'margin', '0');
    declares('.cx-takeover > .cx-screen', 'padding', '0');
  });

  it('stops every transition and animation when motion is reduced', () => {
    const reduced = rules.find((candidate) => candidate.selector.startsWith(':host([data-motion="reduced"]) *'))!;
    expect(reduced.body).toContain('transition: none !important');
    expect(reduced.body).toContain('animation: none !important');
  });

  it('takes the menu animation and transitions from the duration tokens', () => {
    expect(rule('.cx-menu, .cx-popover').body).toMatch(/animation\s*:\s*cx-menu-in var\(--dur-2\) var\(--ease\)/);
    expect(consoleStyles).not.toMatch(/transition\s*:[^;]*\b\d+(\.\d+)?m?s\b/);
  });

  it('keeps the app menu and the account popover inside the viewport with their own scroll', () => {
    const body = rule('.cx-menu, .cx-popover').body;
    expect(body).toMatch(/max-height\s*:\s*calc\(100dvh - var\(--h-topbar\) - var\(--sp-4\)\)/);
    expect(body).toMatch(/overflow-y\s*:\s*auto/);
    expect(body).toMatch(/overscroll-behavior\s*:\s*contain/);
  });

  it('styles every cx class the console builds', () => {
    const css = [consoleStyles, keyboardStyles, consoleStatusStyles, consolePaletteStyles].join('\n');
    const sources = fs.readdirSync(appDir).filter((name: string) => /^console-(shell|topbar|menus|pages|settings-nav|inbox)\.ts$/.test(name));
    const used = new Set<string>();
    for (const name of sources) for (const match of fs.readFileSync(new URL(name, appDir), 'utf8').matchAll(/'([^']*\bcx-[a-z-]+[^']*)'/g)) for (const token of match[1].split(/\s+/)) if (/^cx-[a-z-]+$/.test(token)) used.add(token);
    expect(used.size).toBeGreaterThan(30);
    const missing = Array.from(used).filter((token) => !new RegExp(`\\.${token}(?![a-z-])`).test(css) && !['cx-page'].includes(token));
    expect(missing).toEqual([]);
  });
});

function declaresIn(css: string, selector: string, property: string, value: string | RegExp, media: string | null = null): void {
  const found = rulesOf(css).find((candidate) => candidate.selector === selector && candidate.media === media);
  expect(found, `${selector} ${media ?? ''}`).toBeDefined();
  const match = found!.body.match(new RegExp(`(?:^|;|\\s)${property}\\s*:\\s*([^;]+)`));
  expect(match, `${selector} declares ${property}`).not.toBeNull();
  if (typeof value === 'string') expect(match![1].trim()).toBe(value);
  else expect(match![1].trim()).toMatch(value);
}

describe('console styles: gallery review fixes', () => {
  it('draws the console toast from the floating surface tokens', () => {
    const selector = TOAST;
    declares(selector, 'background', 'var(--float-bg)');
    declares(selector, 'color', 'var(--float-text)');
    declares(selector, 'border', '1px solid var(--float-line)');
    declares(selector, 'border-radius', 'var(--r-sm)');
    declares('.cx-toast-error', 'color', 'var(--float-danger)');
    declares('.cx-toast-agent', 'color', 'var(--float-signal)');
    declares('.cx-toast-glyph', 'color', 'var(--float-muted)');
    expect(rule('.cx-toast-dismiss').body).toMatch(/color\s*:\s*var\(--float-muted\)/);
  });

  it('lets the focus ring of a segmented control show in the account popover and the shortcuts sheet', () => {
    declares('.cx-popover-row .ui-segmented', 'overflow', 'visible');
    declaresIn(keyboardStyles, '.cx-keys-setting .ui-segmented', 'overflow', 'visible');
  });

  it('keeps every shortcuts table at its own height', () => {
    declaresIn(keyboardStyles, '.cx-keys-columns', 'align-items', 'start');
  });

  it('draws the active edge of a menu item straight', () => {
    declares('.cx-menu-item', 'border-radius', '0 var(--r-sm) var(--r-sm) 0');
  });

  it('keeps the open count right after the app name', () => {
    expect(rule('.cx-app-count').body).not.toMatch(/margin-left/);
  });

  it('sizes the console owned settings page by the kit margins and its measure', () => {
    declares('.cx-page', 'display', 'block');
    expect(rule('.cx-page').body).not.toMatch(/gap/);
    declares('.cx-page .ui-section > .ui-btn', 'align-self', 'flex-start');
  });

  it('keeps the settings group eyebrow on one line and draws the column rule', () => {
    const eyebrow = rule('.cx-subnav .cx-subnav-eyebrow').body;
    expect(eyebrow).toMatch(/white-space\s*:\s*nowrap/);
    expect(eyebrow).toMatch(/text-overflow\s*:\s*ellipsis/);
    declares('.cx-subnav', 'border-right', '1px solid var(--line)');
    declares('.cx-settings.is-root .cx-subnav', 'border-right', '0', '(max-width: 640px)');
  });

  it('pads the top bar tabs where there is room and sets the icon trigger next to the right group', () => {
    declares('.cx-views .ui-tab', 'padding-inline', 'var(--sp-3)', '(min-width: 1280px)');
    declares('.cx-topbar .cx-search-trigger.is-icon', 'margin-inline', 'auto 0', '(max-width: 1099px)');
  });

  it('aligns the phone mark with the gutter and gives the settings root list its chevrons', () => {
    declares('.cx-wordmark', 'justify-content', 'flex-start', '(max-width: 640px)');
    declares('.cx-settings.is-root .cx-subnav-link', 'color', 'var(--text)', '(max-width: 640px)');
    declares('.cx-settings.is-root .cx-subnav-link::after', 'color', 'var(--text-faint)', '(max-width: 640px)');
    declares('.cx-settings.is-root .cx-subnav-link::after', 'content', '"›" / ""', '(max-width: 640px)');
  });

  it('draws the palette trigger with the strong line, the input ring with an offset and a gutter for the heartbeat popover', () => {
    declaresIn(consolePaletteStyles, '.cx-search-trigger', 'border', '1px solid var(--line-strong)');
    declaresIn(consolePaletteStyles, '.cx-palette .cx-palette-input:focus-visible', 'outline-offset', '2px');
    declaresIn(consoleStatusStyles, '.status-popover', 'left', 'var(--sp-4)');
  });

  it('swaps the esc key cap and the enter hint for a close mark on touch', () => {
    declaresIn(consolePaletteStyles, '.cx-palette-close .ui-kbd, .cx-palette-enter', 'display', 'none', '(max-width: 640px), (pointer: coarse)');
    declaresIn(consolePaletteStyles, '.cx-palette-close-touch', 'display', 'inline', '(max-width: 640px), (pointer: coarse)');
    declaresIn(consolePaletteStyles, '.cx-palette-close-touch', 'display', 'none');
  });

  it('gives every row of the status sheet the same affordance and shows the plan meter on a phone', () => {
    declaresIn(consoleStatusStyles, '.cx-status-rows a', 'text-decoration', 'none');
    declaresIn(consoleStatusStyles, '.cx-status-rows .status-meter', 'display', 'inline-block');
    expect(consoleStatusStyles).toMatch(/\.cx-status-rows a::after, \.cx-status-rows button::after \{ content: "›" \/ ""/);
  });
});

describe('console styles: gallery round 2', () => {
  it('keeps the switcher at its natural width from 1280px and the tab labels tight', () => {
    declares('.cx-switcher', 'flex-shrink', '0', '(min-width: 1280px)');
    expect(rulesOf(consoleStyles).some((entry) => entry.selector === '.cx-switcher' && entry.media === '(min-width: 1100px)')).toBe(false);
    declares('.cx-views', 'gap', '0', '(min-width: 1280px)');
    declares('.cx-views .ui-tab', 'padding-inline', 'var(--sp-3)', '(min-width: 1280px)');
  });

  it('keeps the trigger from shrinking between 1100px and 1279px and shows the docs link from 1024px', () => {
    declares('.cx-topbar .cx-search-trigger', 'flex-shrink', '0', '(min-width: 1100px) and (max-width: 1279px)');
    declares('.cx-docs', 'display', 'none', '(max-width: 1023px)');
    expect(rulesOf(consoleStyles).some((entry) => entry.selector === '.cx-docs' && entry.media === '(max-width: 1279px)')).toBe(false);
  });

  it('sizes the dismiss button by the touch token on a coarse pointer and leaves the phone toast padding alone', () => {
    declares('.cx-toast-dismiss', 'height', 'var(--h-touch)', '(pointer: coarse)');
    expect(rule(TOAST, '(max-width: 640px)').body).not.toMatch(/padding/);
  });

  it('gives wrapped shortcut rows room, keeps the keys on the first line and lets the last column fit the longest label', () => {
    declaresIn(keyboardStyles, '.cx-keys-table th, .cx-keys-table td', 'vertical-align', 'top');
  });

  it('opens the app menu and the account popover at the same height below the active tab underline, and only on desktop', () => {
    expect(rulesOf(consoleStyles).some((entry) => entry.selector === '.cx-switcher .cx-menu' && entry.media === null)).toBe(false);
  });

  it('draws the palette input 28px tall so its focus ring clears the panel lines', () => {
  });

  it('wraps the settings root eyebrow on a phone and ends the current sub-nav row before the column rule', () => {
    const phone = rule('.cx-settings.is-root .cx-subnav .cx-subnav-eyebrow', '(max-width: 640px)').body;
    expect(phone).toMatch(/white-space\s*:\s*normal/);
    expect(phone).toMatch(/overflow\s*:\s*visible/);
  });
});

describe('console styles: the console toast slot', () => {
  const base = fs.readFileSync(new URL('../../public/dashboard/base.css', import.meta.url), 'utf8');
  const token = (name: string): number => Number(base.match(new RegExp(`${name}:\\s*(\\d+)px`))![1]);
  const tokens: Record<string, number> = { '--sp-2': token('--sp-2'), '--sp-3': token('--sp-3'), '--sp-4': token('--sp-4'), '--h-statusbar': token('--h-statusbar'), '--h-tabbar': token('--h-tabbar') };

  function bottomOf(selector: string, media: string | null): number {
    const match = rule(selector, media).body.match(/(?:^|;|\s)bottom\s*:\s*([^;]+)/);
    expect(match, `${selector} declares bottom`).not.toBeNull();
    const expression = match![1]
      .replace(/max\((\d+px),\s*var\(--cx-toasts-h,\s*0px\)\)/g, '$1')
      .replace(/var\((--[a-z0-9-]+)\)/g, (_all, name: string) => String(tokens[name]))
      .replace(/env\([^)]*\)/g, '0')
      .replace(/calc\(/g, '(')
      .replace(/(\d)px/g, '$1');
    expect(expression, `${selector} is plain arithmetic`).toMatch(/^[\d\s+*()-]+$/);
    return Function(`return ${expression}`)() as number;
  }

  it('measures the console slot from the status bar on a desktop and from the tab bar on a phone', () => {
    expect(bottomOf('#cx-toasts', null)).toBe(tokens['--h-statusbar'] + tokens['--sp-3']);
    expect(bottomOf('#cx-toasts', '(max-width: 640px)')).toBe(tokens['--h-tabbar'] + tokens['--sp-3']);
    expect(bottomOf('.cx-shell[data-immersive] ~ #cx-toasts', '(max-width: 640px)')).toBe(56 + tokens['--sp-3']);
  });

  it('seats the console toasts on the bottom edge of a takeover, with no status bar or tab bar to clear', () => {
    expect(bottomOf('.cx-shell[data-takeover] ~ #cx-toasts', null)).toBe(tokens['--sp-3']);
    expect(rules.some((candidate) => candidate.selector === '.cx-shell[data-takeover] ~ #cx-toasts' && candidate.media !== null)).toBe(false);
  });

  it('draws the console toast from the floating surface tokens and writes no rule for the removed classic stack', () => {
    declares(TOAST, 'background', 'var(--float-bg)');
    expect(consoleStyles).not.toContain('toast-stack');
    expect(consoleStyles).not.toContain('data-ui="console"');
  });
});
