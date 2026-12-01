import { el } from './dom';

const SVG_NS = 'http://www.w3.org/2000/svg';
const COPIED_MS = 2000;
const COPIED_LABEL = 'copied ✓';
const COPIED_STATUS = 'Copied to clipboard';

let idCounter = 0;

function uniqueId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${idCounter}`;
}

function setAttrs(node: Element, attrs: Record<string, string | number | boolean | null | undefined>): void {
  for (const [name, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) node.removeAttribute(name);
    else node.setAttribute(name, value === true ? '' : String(value));
  }
}

function svgNode<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
  return node;
}

function clear(node: Element): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}

export type IconName = 'alert' | 'check';

export function icon(name: IconName, size = 14): SVGSVGElement {
  const svg = svgNode('svg', {
    viewBox: '0 0 16 16',
    width: size,
    height: size,
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 1.5,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
    focusable: 'false',
    class: `ui-icon ui-icon-${name}`
  });
  if (name === 'alert') {
    svg.append(svgNode('path', { d: 'M8 2.2l6.2 11H1.8z' }), svgNode('path', { d: 'M8 6.6v3M8 11.6h.01' }));
  } else {
    svg.append(svgNode('path', { d: 'M3 8.5l3.2 3L13 4.5' }));
  }
  return svg;
}

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-solid' | 'link' | 'ink-primary' | 'ink-secondary';
export type ButtonSize = 'default' | 'dense' | 'large';

export interface ButtonOptions {
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  hint?: string;
  shortcut?: string;
  type?: 'button' | 'submit' | 'reset';
  id?: string;
  ariaLabel?: string;
  pressed?: boolean;
  onClick?: (event: MouseEvent) => void;
}

const HINTLESS: ReadonlySet<ButtonVariant> = new Set(['danger-solid', 'link']);

const KEY_NAMES: Record<string, string> = { '⏎': 'Enter', '⎋': 'Escape', esc: 'Escape', enter: 'Enter', '⌘': 'Meta', '⇧': 'Shift', '⌥': 'Alt' };

export function keyShortcut(hint: string): string {
  const named = KEY_NAMES[hint.toLowerCase()] ?? KEY_NAMES[hint];
  if (named) return named;
  return hint.length === 1 ? hint.toLowerCase() : hint;
}

function buttonClasses(variant: ButtonVariant, size: ButtonSize): string {
  return ['ui-btn', `ui-btn-${variant}`, size === 'default' ? '' : `ui-btn-${size}`].filter(Boolean).join(' ');
}

function buttonParts(label: string, hint: string | undefined, variant: ButtonVariant): HTMLElement[] {
  const parts = [el('span', { class: 'ui-btn-label', text: label })];
  if (hint && !HINTLESS.has(variant)) parts.push(el('span', { class: 'hint', 'aria-hidden': 'true', text: hint }));
  return parts;
}

function isBlocked(node: Element): boolean {
  return node.getAttribute('aria-busy') === 'true' || node.getAttribute('aria-disabled') === 'true';
}

function blockWhileBusy(node: HTMLElement): void {
  node.addEventListener('click', (event) => {
    if (!isBlocked(node)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  });
}

export function button(options: ButtonOptions): HTMLButtonElement {
  const variant = options.variant ?? 'secondary';
  const node = el('button', { class: buttonClasses(variant, options.size ?? 'default') }, buttonParts(options.label, options.hint, variant));
  node.setAttribute('type', options.type ?? 'button');
  setAttrs(node, { id: options.id, 'aria-label': options.ariaLabel });
  if (options.hint && !HINTLESS.has(variant)) node.setAttribute('aria-keyshortcuts', options.shortcut ?? keyShortcut(options.hint));
  else if (options.shortcut) node.setAttribute('aria-keyshortcuts', options.shortcut);
  if (options.pressed !== undefined) node.setAttribute('aria-pressed', String(options.pressed));
  blockWhileBusy(node);
  if (options.onClick) node.addEventListener('click', options.onClick);
  return node;
}

export interface ButtonLinkOptions {
  label: string;
  href: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  hint?: string;
  external?: boolean;
}

export function buttonLink(options: ButtonLinkOptions): HTMLAnchorElement {
  const variant = options.variant ?? 'link';
  const node = el('a', { class: buttonClasses(variant, options.size ?? 'default') }, buttonParts(options.label, options.hint, variant));
  node.setAttribute('href', options.href);
  if (options.external) setAttrs(node, { target: '_blank', rel: 'noopener noreferrer' });
  if (options.hint && !HINTLESS.has(variant)) node.setAttribute('aria-keyshortcuts', keyShortcut(options.hint));
  return node;
}

function labelOf(node: HTMLElement): HTMLElement {
  return node.querySelector<HTMLElement>('.ui-btn-label') ?? node;
}

export function setButtonLabel(node: HTMLElement, label: string): void {
  labelOf(node).textContent = label;
}

const DOT_COUNT = 3;

function loadingDots(): HTMLElement {
  const steps = el('span', { class: 'ui-dots-step' });
  for (let index = 0; index < DOT_COUNT; index += 1) steps.append(el('i', { text: '.' }));
  return el('span', { class: 'ui-dots', 'aria-hidden': 'true' }, [el('span', { class: 'ui-dots-static', text: '…' }), steps]);
}

export function setButtonLoading(node: HTMLElement, loading: boolean): void {
  const busy = node.getAttribute('aria-busy') === 'true';
  if (loading === busy) return;
  if (loading) {
    const width = node.getBoundingClientRect().width || node.offsetWidth;
    if (width > 0) node.style.minWidth = `${width}px`;
    node.setAttribute('aria-busy', 'true');
    node.append(loadingDots());
    return;
  }
  node.removeAttribute('aria-busy');
  node.style.minWidth = '';
  node.querySelector('.ui-dots')?.remove();
}

export function setButtonDisabled(node: HTMLElement, disabled: boolean): void {
  if (disabled) node.setAttribute('aria-disabled', 'true');
  else node.removeAttribute('aria-disabled');
}

const copiedTimers = new WeakMap<HTMLElement, number>();

export function flashButtonCopied(node: HTMLElement, copiedLabel = COPIED_LABEL): void {
  const label = labelOf(node);
  window.clearTimeout(copiedTimers.get(node));
  const original = node.dataset.copyLabel ?? label.textContent ?? '';
  node.dataset.copyLabel = original;
  label.dataset.sizer = original;
  label.textContent = copiedLabel;
  node.dataset.copied = 'true';
  copiedTimers.set(node, window.setTimeout(() => {
    label.textContent = original;
    label.dataset.sizer = copiedLabel;
    delete node.dataset.copied;
    delete node.dataset.copyLabel;
    copiedTimers.delete(node);
  }, COPIED_MS));
}

export interface CopyOptions {
  label: string;
  text: string | (() => string);
  copiedLabel?: string;
  statusText?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  hint?: string;
  id?: string;
  onCopied?: () => void;
  onFailed?: (error: unknown) => void;
}

export interface CopyControl {
  root: HTMLSpanElement;
  button: HTMLButtonElement;
  status: HTMLElement;
  copy: () => Promise<boolean>;
}

export function copyButton(options: CopyOptions): CopyControl {
  const copiedLabel = options.copiedLabel ?? COPIED_LABEL;
  const statusText = options.statusText ?? COPIED_STATUS;
  const node = button({ label: options.label, variant: options.variant, size: options.size, hint: options.hint, id: options.id });
  const label = labelOf(node);
  label.dataset.sizer = copiedLabel;
  const status = el('span', { class: 'sr-only', 'aria-live': 'polite' });
  status.setAttribute('role', 'status');
  const root = el('span', { class: 'ui-copy' }, [node, status]);
  let statusTimer = 0;
  const copy = async (): Promise<boolean> => {
    const text = typeof options.text === 'function' ? options.text() : options.text;
    try {
      await navigator.clipboard.writeText(text);
    } catch (error) {
      options.onFailed?.(error);
      return false;
    }
    flashButtonCopied(node, copiedLabel);
    status.textContent = statusText;
    window.clearTimeout(statusTimer);
    statusTimer = window.setTimeout(() => { status.textContent = ''; }, COPIED_MS);
    options.onCopied?.();
    return true;
  };
  node.addEventListener('click', () => { void copy(); });
  return { root, button: node, status, copy };
}

export interface FieldOptions {
  id: string;
  label: string;
  type?: 'text' | 'email' | 'password' | 'url' | 'search' | 'number' | 'tel';
  value?: string;
  name?: string;
  placeholder?: string;
  autocomplete?: string;
  hint?: string;
  required?: boolean;
  readOnly?: boolean;
  disabled?: boolean;
  size?: 'default' | 'auth';
  summaryName?: string;
  validate?: (value: string) => string | null;
  copyLabel?: string;
  showLabel?: string;
  hideLabel?: string;
  onInput?: (value: string) => void;
}

export interface FieldControl {
  root: HTMLDivElement;
  input: HTMLInputElement;
  label: HTMLLabelElement;
  error: HTMLParagraphElement;
  name: string;
  summaryName: string;
  value: () => string;
  isInvalid: () => boolean;
  setError: (message: string | null) => void;
  setHint: (text: string | null) => void;
  setChecking: (text: string | null) => void;
  validate: () => string | null;
}

export function field(options: FieldOptions): FieldControl {
  const { id } = options;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const type = options.type ?? 'text';
  const input = el('input', { class: 'ui-field-input', id });
  setAttrs(input, {
    type,
    name: options.name ?? id,
    placeholder: options.placeholder,
    autocomplete: options.autocomplete,
    required: options.required,
    readonly: options.readOnly,
    disabled: options.disabled
  });
  if (options.value !== undefined) input.value = options.value;
  const label = el('label', { class: 'ui-field-label', text: options.label });
  label.setAttribute('for', id);
  const row = el('div', { class: 'ui-field-row' }, [label]);
  const error = el('p', { class: 'field-error', id: errorId });
  const control = el('div', { class: 'ui-field-control' }, [input]);
  const root = el('div', { class: ['ui-field', options.size === 'auth' ? 'ui-field-auth' : '', options.readOnly ? 'ui-field-readonly' : ''].filter(Boolean).join(' ') }, [row, control, error]);

  let baseHint = options.hint ?? null;
  let checking: string | null = null;
  let hintNode: HTMLElement | null = null;
  let invalid = false;

  const syncDescribedBy = (): void => {
    const ids = [hintNode ? hintId : '', invalid ? errorId : ''].filter(Boolean);
    if (ids.length > 0) input.setAttribute('aria-describedby', ids.join(' '));
    else input.removeAttribute('aria-describedby');
  };
  const renderHint = (): void => {
    const text = checking ?? baseHint;
    if (text === null || text === '') {
      hintNode?.remove();
      hintNode = null;
    } else {
      if (!hintNode) {
        hintNode = el('span', { class: 'ui-field-hint', id: hintId });
        row.append(hintNode);
      }
      hintNode.textContent = text;
    }
    syncDescribedBy();
  };
  const setError = (message: string | null): void => {
    clear(error);
    const text = message ?? '';
    invalid = text !== '';
    if (invalid) {
      input.setAttribute('aria-invalid', 'true');
      error.append(icon('alert'), el('span', { text }));
    } else {
      input.removeAttribute('aria-invalid');
    }
    syncDescribedBy();
  };
  renderHint();

  if (type === 'password') {
    const showLabel = options.showLabel ?? 'show';
    const hideLabel = options.hideLabel ?? 'hide';
    const toggle = el('button', { class: 'ui-field-toggle', text: showLabel, 'aria-pressed': 'false', 'aria-controls': id });
    toggle.setAttribute('type', 'button');
    toggle.addEventListener('click', () => {
      const revealed = toggle.getAttribute('aria-pressed') !== 'true';
      toggle.setAttribute('aria-pressed', String(revealed));
      toggle.textContent = revealed ? hideLabel : showLabel;
      input.setAttribute('type', revealed ? 'text' : 'password');
    });
    control.append(toggle);
  }
  if (options.readOnly && options.copyLabel) {
    const copier = copyButton({ label: options.copyLabel, text: () => input.value, size: 'dense' });
    control.append(copier.root);
  }

  const validate = (): string | null => {
    const message = options.validate?.(input.value) ?? null;
    setError(message);
    return message;
  };
  input.addEventListener('input', () => {
    if (invalid && options.validate && options.validate(input.value) === null) setError(null);
    options.onInput?.(input.value);
  });

  return {
    root,
    input,
    label,
    error,
    name: options.name ?? id,
    summaryName: options.summaryName ?? options.label,
    value: () => input.value,
    isInvalid: () => invalid,
    setError,
    setHint: (text) => { baseHint = text; renderHint(); },
    setChecking: (text) => { checking = text; renderHint(); },
    validate
  };
}

export function fieldSummary(names: string[]): string {
  const count = names.length;
  const list = count <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[count - 1]}`;
  return `Check ${count} field${count === 1 ? '' : 's'}: ${list}.`;
}

export interface FormOptions {
  fields: FieldControl[];
  actions?: HTMLElement[];
  onSubmit: (values: Record<string, string>) => void | Promise<void>;
  summarize?: (names: string[]) => string;
  id?: string;
  ariaLabel?: string;
}

export interface FormControl {
  root: HTMLFormElement;
  alert: HTMLParagraphElement;
  status: HTMLParagraphElement;
  validate: () => boolean;
  invalidFields: () => FieldControl[];
  focusFirstInvalid: () => void;
  setAlert: (message: string | null) => void;
  setStatus: (message: string | null) => void;
  resetValidation: () => void;
}

export function form(options: FormOptions): FormControl {
  const summarize = options.summarize ?? fieldSummary;
  const alert = el('p', { class: 'form-alert' });
  alert.setAttribute('role', 'alert');
  const status = el('p', { class: 'form-status' });
  status.setAttribute('role', 'status');
  const root = el('form', { class: 'ui-form' }, [...options.fields.map((item) => item.root), alert, status, ...(options.actions ?? [])]);
  setAttrs(root, { novalidate: true, id: options.id, 'aria-label': options.ariaLabel });

  let submitted = false;
  let summaryShown = false;

  const invalidFields = (): FieldControl[] => options.fields.filter((item) => item.isInvalid());
  const focusFirstInvalid = (): void => invalidFields()[0]?.input.focus();
  const setAlert = (message: string | null): void => {
    alert.textContent = message ?? '';
    summaryShown = false;
  };
  const setStatus = (message: string | null): void => {
    status.textContent = message ?? '';
  };
  const validate = (): boolean => {
    for (const item of options.fields) item.validate();
    return invalidFields().length === 0;
  };

  root.addEventListener('submit', (event) => {
    event.preventDefault();
    submitted = true;
    if (!validate()) {
      alert.textContent = summarize(invalidFields().map((item) => item.summaryName));
      summaryShown = true;
      focusFirstInvalid();
      return;
    }
    setAlert(null);
    const values: Record<string, string> = {};
    for (const item of options.fields) values[item.name] = item.value();
    void options.onSubmit(values);
  });

  for (const item of options.fields) {
    item.input.addEventListener('blur', () => {
      if (!submitted) return;
      item.validate();
      if (summaryShown && invalidFields().length === 0) setAlert(null);
    });
  }

  const resetValidation = (): void => {
    submitted = false;
    for (const item of options.fields) item.setError(null);
    setAlert(null);
    setStatus(null);
  };

  return { root, alert, status, validate, invalidFields, focusFirstInvalid, setAlert, setStatus, resetValidation };
}

export interface LinkTabItem {
  id: string;
  label: string;
  href: string;
  count?: number | string;
}

export interface LinkTabsOptions {
  kind: 'links';
  label: string;
  items: LinkTabItem[];
  current: string;
  bar?: boolean;
}

export interface PanelTabItem {
  id: string;
  label: string;
  count?: number | string;
}

export interface PanelTabsOptions {
  kind: 'panels';
  label: string;
  idPrefix: string;
  items: PanelTabItem[];
  selected?: string;
  panels?: Record<string, HTMLElement>;
  onSelect?: (id: string) => void;
}

export interface TabsControl {
  root: HTMLDivElement;
  tabs: HTMLButtonElement[];
  selected: () => string;
  select: (id: string, options?: { focus?: boolean }) => void;
}

function tabContent(label: string, count: number | string | undefined): HTMLElement[] {
  const parts = [el('span', { class: 'ui-tab-label', text: label })];
  if (count !== undefined) parts.push(el('span', { class: 'ui-tab-count', text: String(count) }));
  return parts;
}

export function tabs(options: LinkTabsOptions): HTMLElement;
export function tabs(options: PanelTabsOptions): TabsControl;
export function tabs(options: LinkTabsOptions | PanelTabsOptions): HTMLElement | TabsControl {
  if (options.kind === 'links') {
    const nav = el('nav', { class: options.bar ? 'ui-tabs ui-tabs-bar' : 'ui-tabs', 'aria-label': options.label });
    for (const item of options.items) {
      const link = el('a', { class: 'ui-tab' }, tabContent(item.label, item.count));
      link.setAttribute('href', item.href);
      if (item.id === options.current) link.setAttribute('aria-current', 'page');
      nav.append(link);
    }
    return nav;
  }
  return panelTabs(options);
}

function panelTabs(options: PanelTabsOptions): TabsControl {
  const tabId = (id: string): string => `${options.idPrefix}-tab-${id}`;
  const panelId = (id: string): string => `${options.idPrefix}-panel-${id}`;
  const root = el('div', { class: 'ui-tabs', 'aria-label': options.label });
  root.setAttribute('role', 'tablist');
  let selected = options.selected ?? options.items[0]?.id ?? '';
  const nodes = options.items.map((item) => {
    const node = el('button', { class: 'ui-tab', id: tabId(item.id), 'aria-controls': panelId(item.id) }, tabContent(item.label, item.count));
    setAttrs(node, { type: 'button', role: 'tab' });
    return node;
  });
  root.append(...nodes);
  for (const item of options.items) {
    const panel = options.panels?.[item.id];
    if (!panel) continue;
    setAttrs(panel, { id: panelId(item.id), role: 'tabpanel', 'aria-labelledby': tabId(item.id), tabindex: 0 });
  }
  const paint = (): void => {
    options.items.forEach((item, index) => {
      const on = item.id === selected;
      nodes[index].setAttribute('aria-selected', String(on));
      nodes[index].setAttribute('tabindex', on ? '0' : '-1');
      const panel = options.panels?.[item.id];
      if (panel) panel.hidden = !on;
    });
  };
  const select = (id: string, selectOptions: { focus?: boolean } = {}): void => {
    const index = options.items.findIndex((item) => item.id === id);
    if (index < 0) return;
    const changed = selected !== id;
    selected = id;
    paint();
    if (selectOptions.focus) nodes[index].focus();
    if (changed) options.onSelect?.(id);
  };
  nodes.forEach((node, index) => {
    node.addEventListener('click', () => select(options.items[index].id));
    node.addEventListener('keydown', (event) => {
      const last = nodes.length - 1;
      const target = event.key === 'ArrowRight' ? (index === last ? 0 : index + 1)
        : event.key === 'ArrowLeft' ? (index === 0 ? last : index - 1)
        : event.key === 'Home' ? 0
        : event.key === 'End' ? last
        : -1;
      if (target < 0) return;
      event.preventDefault();
      select(options.items[target].id, { focus: true });
    });
  });
  paint();
  return { root, tabs: nodes, selected: () => selected, select };
}

export interface SegmentedOption {
  value: string;
  label: string;
  count?: number | string;
  disabled?: boolean;
}

export interface SegmentedOptions {
  label: string;
  options: SegmentedOption[];
  value: string;
  onChange?: (value: string) => void;
}

export interface SegmentedControl {
  root: HTMLDivElement;
  buttons: HTMLButtonElement[];
  value: () => string;
  setValue: (value: string) => void;
}

export function segmented(options: SegmentedOptions): SegmentedControl {
  const root = el('div', { class: 'ui-segmented', 'aria-label': options.label });
  root.setAttribute('role', 'group');
  let current = options.value;
  const buttons = options.options.map((option) => {
    const node = el('button', { class: 'ui-seg' }, tabContent(option.label, option.count));
    node.setAttribute('type', 'button');
    if (option.disabled) node.setAttribute('aria-disabled', 'true');
    return node;
  });
  root.append(...buttons);
  const paint = (): void => {
    options.options.forEach((option, index) => buttons[index].setAttribute('aria-pressed', String(option.value === current)));
  };
  const setValue = (value: string): void => {
    if (!options.options.some((option) => option.value === value)) return;
    current = value;
    paint();
  };
  buttons.forEach((node, index) => {
    node.addEventListener('click', () => {
      const option = options.options[index];
      if (option.disabled || option.value === current) return;
      current = option.value;
      paint();
      options.onChange?.(option.value);
    });
  });
  paint();
  return { root, buttons, value: () => current, setValue };
}

export function tag(text: string, srLabel = 'category'): HTMLSpanElement {
  const node = el('span', { class: 'tag' });
  if (srLabel) node.append(el('span', { class: 'sr-only', text: `${srLabel} ` }));
  node.append(el('span', { 'aria-hidden': 'true', text: '[' }), document.createTextNode(text), el('span', { 'aria-hidden': 'true', text: ']' }));
  return node;
}

export type Severity = 'critical' | 'high' | 'medium' | 'low';

export const SEVERITY_BARS: Record<Severity, number> = { critical: 4, high: 3, medium: 2, low: 1 };

const BAR_HEIGHTS = [4, 6.4, 8.8, 11.2];
const BAR_STEP = 4;
const BAR_WIDTH = 3;
const METER_WIDTH = 15;
const METER_HEIGHT = 13;
const EMPTY_BAR_OPACITY = '.2';

export function sevBars(level: Severity): SVGSVGElement {
  const svg = svgNode('svg', { class: 'ui-sev-bars', width: METER_WIDTH, height: METER_HEIGHT, viewBox: `0 0 ${METER_WIDTH} ${METER_HEIGHT}`, 'aria-hidden': 'true', focusable: 'false' });
  BAR_HEIGHTS.forEach((height, index) => {
    const bar = svgNode('rect', { x: index * BAR_STEP, y: METER_HEIGHT - height, width: BAR_WIDTH, height, fill: 'currentColor' });
    if (index >= SEVERITY_BARS[level]) bar.setAttribute('opacity', EMPTY_BAR_OPACITY);
    svg.append(bar);
  });
  return svg;
}

export function sevMeter(level: Severity, word: string = level): HTMLSpanElement {
  const node = el('span', { class: `ui-sev ui-sev-${level}` });
  node.append(sevBars(level), el('span', { class: 'ui-sev-word', text: word }));
  return node;
}

export function railClass(level: Severity): string {
  return `ui-rail ui-rail-${level}`;
}

export function rank(position: number, selected = false): HTMLSpanElement {
  const digits = String(position).padStart(2, '0');
  const node = el('span', { class: selected ? 'ui-rank ui-rank-selected' : 'ui-rank' });
  if (selected) node.append(el('span', { 'aria-hidden': 'true', text: '›' }));
  node.append(document.createTextNode(digits));
  return node;
}

export interface ReportCountOptions {
  singular?: string;
  plural?: string;
  newCount?: number | null;
}

export function reportCount(count: number, options: ReportCountOptions = {}): HTMLDivElement {
  const word = count === 1 ? (options.singular ?? 'report') : (options.plural ?? 'reports');
  const node = el('div', { class: 'ui-count' }, [el('span', { class: 'ui-count-num', text: String(count) }), el('span', { class: 'ui-count-word', text: word })]);
  if (options.newCount) node.append(el('span', { class: 'ui-count-new', text: `+${options.newCount} new` }));
  return node;
}

export type AgentChipState =
  | { kind: 'none' }
  | { kind: 'no-fix' }
  | { kind: 'proposed'; agent: string; checks?: { failed: number; total: number } }
  | { kind: 'shipped'; agent: string }
  | { kind: 'resolved' }
  | { kind: 'dismissed' }
  | { kind: 'raised'; destination: string; href?: string };

function glyph(text: string, className = 'agent-glyph'): HTMLSpanElement {
  return el('span', { class: className, 'aria-hidden': 'true', text });
}

function agentLine(parts: Node[], className = 'agent-line'): HTMLSpanElement {
  const line = el('span', { class: className });
  line.append(...parts);
  return line;
}

export function agentChip(state: AgentChipState): HTMLElement {
  const chip = (kind: string, lines: HTMLElement[], tagName: 'span' | 'a' = 'span'): HTMLElement => {
    const node = el(tagName, { class: `agent-chip agent-chip-${kind}` });
    node.append(...lines);
    return node;
  };
  switch (state.kind) {
    case 'none':
      return chip('none', [agentLine([glyph('—'), el('span', { class: 'sr-only', text: 'no agent' })])]);
    case 'no-fix':
      return chip('no-fix', [agentLine([document.createTextNode('no fix yet')])]);
    case 'proposed':
      if (state.checks && state.checks.failed > 0) {
        const { failed, total } = state.checks;
        return chip('proposed', [
          agentLine([glyph('●', 'agent-dot'), el('span', { class: 'agent-name', text: state.agent }), glyph('→'), document.createTextNode('fix proposed')]),
          agentLine([glyph('✗'), document.createTextNode(`${failed} of ${total} checks failed`)], 'agent-line agent-sub agent-failed')
        ]);
      }
      return chip('proposed', [
        agentLine([glyph('●', 'agent-dot'), glyph('→'), document.createTextNode('fix proposed')]),
        el('span', { class: 'agent-line agent-sub', text: state.agent })
      ]);
    case 'shipped':
      return chip('shipped', [
        agentLine([glyph('✓'), document.createTextNode('fix shipped')]),
        el('span', { class: 'agent-line agent-sub', text: state.agent })
      ]);
    case 'resolved':
      return chip('resolved', [agentLine([glyph('✓'), document.createTextNode('resolved')])]);
    case 'dismissed':
      return chip('dismissed', [agentLine([document.createTextNode('dismissed')])]);
    case 'raised': {
      const node = chip('raised', [agentLine([document.createTextNode(`sent to ${state.destination}`), glyph('↗')])], state.href ? 'a' : 'span');
      if (state.href) setAttrs(node, { href: state.href, target: '_blank', rel: 'noopener noreferrer' });
      return node;
    }
  }
}

export const AGENT_ACTIVE_WINDOW_MS = 15 * 60 * 1000;

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;

export function formatAge(ms: number): string {
  const minutes = Math.floor(Math.max(0, ms) / MS_PER_MINUTE);
  if (minutes < 1) return '<1 min';
  if (minutes < MINUTES_PER_HOUR) return `${minutes} min`;
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  if (hours < HOURS_PER_DAY) return `${hours} h`;
  return `${Math.floor(hours / HOURS_PER_DAY)} d`;
}

export type AgentConnectionState =
  | { kind: 'active'; agent: string; ago: string }
  | { kind: 'idle'; agent: string; ago: string }
  | { kind: 'ready' }
  | { kind: 'none' };

export interface AgentConnectionInput {
  hasKey: boolean;
  agent: string;
  lastUsedMs: number | null;
  nowMs: number;
}

export function agentConnectionState(input: AgentConnectionInput): AgentConnectionState {
  if (!input.hasKey) return { kind: 'none' };
  if (input.lastUsedMs === null) return { kind: 'ready' };
  const age = input.nowMs - input.lastUsedMs;
  const ago = formatAge(age);
  return age < AGENT_ACTIVE_WINDOW_MS ? { kind: 'active', agent: input.agent, ago } : { kind: 'idle', agent: input.agent, ago };
}

export function agentConnection(state: AgentConnectionState, href?: string): HTMLElement {
  const node = el(href ? 'a' : 'span', { class: `agent-connection agent-connection-${state.kind}` });
  if (href) node.setAttribute('href', href);
  switch (state.kind) {
    case 'active':
      node.append(glyph('●', 'agent-dot'), document.createTextNode(`${state.agent} · active ${state.ago} ago`));
      break;
    case 'idle':
      node.append(glyph('○', 'agent-dot'), document.createTextNode(`${state.agent} · last active ${state.ago} ago`));
      break;
    case 'ready':
      node.append(glyph('○', 'agent-dot'), document.createTextNode('agent key ready · not used yet'));
      break;
    case 'none':
      node.append(glyph('○', 'agent-dot'), document.createTextNode('no agent · '), el('span', { class: 'agent-connect-link', text: 'connect' }));
      break;
  }
  return node;
}

export function kbd(key: string): HTMLElement {
  return el('kbd', { class: 'ui-kbd', text: key });
}

export interface CodeBlockOptions {
  code: string;
  ariaLabel: string;
  copyLabel: string;
  copiedLabel?: string;
  statusText?: string;
}

export function codeBlock(options: CodeBlockOptions): HTMLDivElement {
  const pre = el('pre', { class: 'ui-code-scroll' }, [el('code', { text: options.code })]);
  setAttrs(pre, { tabindex: 0, role: 'group', 'aria-label': options.ariaLabel });
  const copier = copyButton({ label: options.copyLabel, text: options.code, copiedLabel: options.copiedLabel, statusText: options.statusText, size: 'dense' });
  return el('div', { class: 'ui-code' }, [pre, copier.root]);
}

export interface NoticeOptions {
  message: string;
  action?: HTMLElement;
  live?: boolean;
}

export function notice(options: NoticeOptions): HTMLDivElement {
  const node = el('div', { class: 'ui-notice' }, [el('span', { class: 'ui-notice-icon' }, []), el('p', { class: 'ui-notice-text', text: options.message })]);
  node.querySelector('.ui-notice-icon')!.append(icon('alert', 16));
  if (options.live) node.setAttribute('role', 'status');
  if (options.action) node.append(el('span', { class: 'ui-notice-action' }, [options.action]));
  return node;
}

export interface MeterOptions {
  label: string;
  value: number;
  max: number;
  min?: number;
  valueText?: string;
  footnote?: string;
  compact?: boolean;
}

export function meter(options: MeterOptions): HTMLDivElement {
  const min = options.min ?? 0;
  const span = options.max - min;
  const ratio = span > 0 ? Math.min(1, Math.max(0, (options.value - min) / span)) : 0;
  const full = options.value >= options.max;
  const fill = el('span', { class: 'ui-meter-fill' });
  fill.style.setProperty('--meter-fill', `${Math.round(ratio * 1000) / 10}%`);
  const track = el('div', { class: 'ui-meter-track' }, [fill]);
  setAttrs(track, {
    role: 'meter',
    'aria-label': options.label,
    'aria-valuenow': options.value,
    'aria-valuemin': min,
    'aria-valuemax': options.max,
    'aria-valuetext': options.valueText
  });
  const node = el('div', { class: options.compact ? 'ui-meter ui-meter-compact' : 'ui-meter' });
  if (full) node.setAttribute('data-full', 'true');
  if (!options.compact) {
    const head = el('div', { class: 'ui-meter-head' }, [el('span', { class: 'ui-meter-label', text: options.label })]);
    if (options.valueText) head.append(el('span', { class: 'ui-meter-value', text: options.valueText }));
    node.append(head);
  }
  node.append(track);
  if (!options.compact && options.footnote) node.append(el('p', { class: 'ui-meter-foot', text: options.footnote }));
  return node;
}

export interface EmptyBlockOptions {
  heading: string;
  body: string;
  action: HTMLElement;
  eyebrow?: string;
  secondary?: HTMLElement;
  art?: Node;
  headingLevel?: 2 | 3;
}

export function emptyBlock(options: EmptyBlockOptions): HTMLElement {
  const node = el('section', { class: 'ui-empty' });
  if (options.art) {
    const lane = el('div', { class: 'ui-empty-art', 'aria-hidden': 'true' });
    lane.append(options.art);
    node.append(lane);
  }
  if (options.eyebrow) node.append(el('p', { class: 'ui-eyebrow', text: options.eyebrow }));
  node.append(el(options.headingLevel === 3 ? 'h3' : 'h2', { class: 'ui-empty-heading', text: options.heading }), el('p', { class: 'ui-empty-body', text: options.body }));
  const actions = el('div', { class: 'ui-empty-actions' }, [options.action]);
  if (options.secondary) actions.append(options.secondary);
  node.append(actions);
  return node;
}

export type BrandMarkSize = 17 | 22 | 26;

export function brandMark(size: BrandMarkSize = 17, onInk = false): HTMLSpanElement {
  const node = el('span', { class: ['wordmark', `wordmark-${size}`, onInk ? 'wordmark-on-ink' : ''].filter(Boolean).join(' ') });
  node.append(document.createTextNode('testosaurus'), el('span', { class: 'wordmark-dot', 'aria-hidden': 'true', text: '.' }));
  return node;
}

export interface PageHeaderOptions {
  title: string;
  scope?: string;
  description?: string;
  nav?: HTMLElement;
  actions?: HTMLElement;
}

export function pageHeader(options: PageHeaderOptions): HTMLElement {
  const header = el('header', { class: 'ui-page-header' });
  if (options.nav) header.append(options.nav);
  const heading = el('h1', { class: 'ui-page-title' });
  heading.append(el('span', { class: 'ui-prompt', 'aria-hidden': 'true', text: '›' }), document.createTextNode(options.title));
  const row = el('div', { class: 'ui-page-title-row' }, [heading]);
  if (options.scope) row.append(el('p', { class: 'ui-eyebrow ui-page-scope', text: options.scope }));
  header.append(row);
  if (options.description) header.append(el('p', { class: 'ui-page-description', text: options.description }));
  if (options.actions) header.append(el('div', { class: 'ui-page-actions' }, [options.actions]));
  return header;
}

export interface PageSectionOptions {
  heading: string;
  description?: string;
  level?: 2 | 3;
  id?: string;
  children?: Node[];
}

export function pageSection(options: PageSectionOptions): HTMLElement {
  const headingId = options.id ?? uniqueId('section');
  const heading = el(options.level === 3 ? 'h3' : 'h2', { class: 'ui-section-heading', id: headingId, text: options.heading });
  const head = el('div', { class: 'ui-section-head' }, [heading]);
  if (options.description) head.append(el('p', { class: 'ui-page-description', text: options.description }));
  const section = el('section', { class: 'ui-section', 'aria-labelledby': headingId }, [head]);
  section.append(...(options.children ?? []));
  return section;
}
