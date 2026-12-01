// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('./styles', () => ({ adoptBaseStyles: async () => {} }));

type Ui = typeof import('./ui');
let ui: Ui;

beforeAll(async () => {
  document.body.innerHTML = '<div id="root"></div>';
  ui = await import('./ui');
});

afterEach(() => {
  document.body.innerHTML = '<div id="root"></div>';
});

function mount(node: Element): ShadowRoot {
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'open' });
  document.body.append(host);
  root.append(node);
  return root;
}

const press = (node: Element, key: string): void => {
  node.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
};

describe('tabs() as navigation links', () => {
  const items = [
    { id: 'inbox', label: 'inbox', href: '/inbox', count: 8 },
    { id: 'overview', label: 'overview', href: '/overview' },
    { id: 'insights', label: 'insights', href: '/insights' }
  ];

  it('renders a labelled nav of links and marks only the current one with aria-current="page"', () => {
    const nav = ui.tabs({ kind: 'links', label: 'Views', items, current: 'overview' });
    expect(nav.tagName).toBe('NAV');
    expect(nav.getAttribute('aria-label')).toBe('Views');
    const links = [...nav.querySelectorAll('a')];
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/inbox', '/overview', '/insights']);
    expect(links.map((link) => link.getAttribute('aria-current'))).toEqual([null, 'page', null]);
  });

  it('is not an ARIA tablist', () => {
    const nav = ui.tabs({ kind: 'links', label: 'Views', items, current: 'inbox' });
    expect(nav.querySelector('[role="tab"], [role="tablist"]')).toBeNull();
    expect(nav.getAttribute('role')).toBeNull();
  });

  it('follows a tab with its count in a separate faint span', () => {
    const nav = ui.tabs({ kind: 'links', label: 'Views', items, current: 'inbox' });
    expect(nav.querySelector('a')!.querySelector('.ui-tab-count')!.textContent).toBe('8');
    expect(nav.querySelectorAll('.ui-tab-count')).toHaveLength(1);
  });

  it('marks the top-bar variant', () => {
    expect(ui.tabs({ kind: 'links', label: 'Views', items, current: 'inbox', bar: true }).classList.contains('ui-tabs-bar')).toBe(true);
  });
});

describe('tabs() as a tablist of panels', () => {
  function build(onSelect = vi.fn()) {
    const panels = { console: document.createElement('div'), screenshot: document.createElement('div'), replay: document.createElement('div') };
    const control = ui.tabs({
      kind: 'panels',
      label: 'Evidence',
      idPrefix: 'evidence',
      items: [{ id: 'console', label: 'console', count: 3 }, { id: 'screenshot', label: 'screenshot' }, { id: 'replay', label: 'replay' }],
      panels,
      onSelect
    });
    const root = mount(control.root);
    return { control, panels, root, onSelect };
  }

  it('renders role="tablist" with a name and role="tab" buttons', () => {
    const { control } = build();
    expect(control.root.getAttribute('role')).toBe('tablist');
    expect(control.root.getAttribute('aria-label')).toBe('Evidence');
    expect(control.tabs.map((tab) => tab.getAttribute('role'))).toEqual(['tab', 'tab', 'tab']);
    expect(control.tabs.every((tab) => tab.getAttribute('type') === 'button')).toBe(true);
  });

  it('selects the first tab by default with roving tabindex', () => {
    const { control } = build();
    expect(control.tabs.map((tab) => tab.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
    expect(control.tabs.map((tab) => tab.getAttribute('tabindex'))).toEqual(['0', '-1', '-1']);
    expect(control.selected()).toBe('console');
  });

  it('wires tab and panel together with ids, aria-controls and aria-labelledby, and hides the other panels', () => {
    const { control, panels } = build();
    expect(control.tabs[0].id).toBe('evidence-tab-console');
    expect(control.tabs[0].getAttribute('aria-controls')).toBe('evidence-panel-console');
    expect(panels.console.id).toBe('evidence-panel-console');
    expect(panels.console.getAttribute('role')).toBe('tabpanel');
    expect(panels.console.getAttribute('aria-labelledby')).toBe('evidence-tab-console');
    expect(panels.console.getAttribute('tabindex')).toBe('0');
    expect(panels.console.hidden).toBe(false);
    expect(panels.screenshot.hidden).toBe(true);
    expect(panels.replay.hidden).toBe(true);
  });

  it('moves selection and focus with the arrow keys, wrapping at both ends', () => {
    const { control, root, onSelect } = build();
    control.tabs[0].focus();
    press(control.tabs[0], 'ArrowRight');
    expect(root.activeElement).toBe(control.tabs[1]);
    expect(control.tabs.map((tab) => tab.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false']);
    expect(control.tabs.map((tab) => tab.getAttribute('tabindex'))).toEqual(['-1', '0', '-1']);
    expect(onSelect).toHaveBeenLastCalledWith('screenshot');
    press(control.tabs[1], 'ArrowRight');
    press(control.tabs[2], 'ArrowRight');
    expect(root.activeElement).toBe(control.tabs[0]);
    press(control.tabs[0], 'ArrowLeft');
    expect(root.activeElement).toBe(control.tabs[2]);
    expect(control.selected()).toBe('replay');
  });

  it('jumps to the first and last tab with Home and End', () => {
    const { control, root } = build();
    press(control.tabs[0], 'End');
    expect(root.activeElement).toBe(control.tabs[2]);
    press(control.tabs[2], 'Home');
    expect(root.activeElement).toBe(control.tabs[0]);
  });

  it('prevents the default of handled keys only', () => {
    const { control } = build();
    const handled = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
    const ignored = new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true });
    control.tabs[0].dispatchEvent(handled);
    control.tabs[1].dispatchEvent(ignored);
    expect(handled.defaultPrevented).toBe(true);
    expect(ignored.defaultPrevented).toBe(false);
  });

  it('shows the matching panel when a tab is clicked and reports the change once', () => {
    const { control, panels, onSelect } = build();
    control.tabs[2].click();
    expect(panels.replay.hidden).toBe(false);
    expect(panels.console.hidden).toBe(true);
    expect(onSelect).toHaveBeenCalledTimes(1);
    control.tabs[2].click();
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('selects by id from code, optionally moving focus, and ignores an unknown id', () => {
    const { control, root } = build();
    control.select('screenshot');
    expect(control.selected()).toBe('screenshot');
    expect(root.activeElement).not.toBe(control.tabs[1]);
    control.select('replay', { focus: true });
    expect(root.activeElement).toBe(control.tabs[2]);
    control.select('nope');
    expect(control.selected()).toBe('replay');
  });

  it('honours an initial selection', () => {
    const control = ui.tabs({ kind: 'panels', label: 'Widget', idPrefix: 'widget', items: [{ id: 'a', label: 'a' }, { id: 'b', label: 'b' }], selected: 'b' });
    expect(control.tabs.map((tab) => tab.getAttribute('aria-selected'))).toEqual(['false', 'true']);
    expect(control.tabs.map((tab) => tab.getAttribute('tabindex'))).toEqual(['-1', '0']);
  });
});

describe('segmented()', () => {
  const options = [{ value: 'issues', label: 'issues', count: 8 }, { value: 'reports', label: 'reports', count: 15 }, { value: 'archive', label: 'archive', disabled: true }];

  it('renders role="group" with a name and buttons that carry aria-pressed', () => {
    const control = ui.segmented({ label: 'View', options, value: 'issues' });
    expect(control.root.getAttribute('role')).toBe('group');
    expect(control.root.getAttribute('aria-label')).toBe('View');
    expect(control.buttons).toHaveLength(3);
    expect(control.buttons.every((node) => node.tagName === 'BUTTON' && node.getAttribute('type') === 'button')).toBe(true);
    expect(control.buttons.map((node) => node.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
  });

  it('is not a radio group or a tablist', () => {
    const control = ui.segmented({ label: 'View', options, value: 'issues' });
    expect(control.root.querySelector('[role="radio"], [role="tab"]')).toBeNull();
  });

  it('switches the pressed option on click and reports it', () => {
    const onChange = vi.fn();
    const control = ui.segmented({ label: 'View', options, value: 'issues', onChange });
    control.buttons[1].click();
    expect(control.value()).toBe('reports');
    expect(control.buttons.map((node) => node.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
    expect(onChange).toHaveBeenCalledWith('reports');
  });

  it('does not report a click on the option that is already pressed', () => {
    const onChange = vi.fn();
    const control = ui.segmented({ label: 'View', options, value: 'issues', onChange });
    control.buttons[0].click();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('marks a disabled option aria-disabled, keeps it focusable and ignores clicks on it', () => {
    const onChange = vi.fn();
    const control = ui.segmented({ label: 'View', options, value: 'issues', onChange });
    const disabled = control.buttons[2];
    expect(disabled.getAttribute('aria-disabled')).toBe('true');
    expect(disabled.hasAttribute('disabled')).toBe(false);
    disabled.click();
    expect(onChange).not.toHaveBeenCalled();
    expect(control.value()).toBe('issues');
  });

  it('follows counts with a faint span', () => {
    const control = ui.segmented({ label: 'View', options, value: 'issues' });
    expect(control.buttons[0].querySelector('.ui-tab-count')!.textContent).toBe('8');
  });

  it('sets the value from code without calling onChange', () => {
    const onChange = vi.fn();
    const control = ui.segmented({ label: 'Range', options: [{ value: '7', label: '7 days' }, { value: '30', label: '30 days' }], value: '7', onChange });
    control.setValue('30');
    expect(control.buttons.map((node) => node.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
    control.setValue('90');
    expect(control.value()).toBe('30');
    expect(onChange).not.toHaveBeenCalled();
  });
});
