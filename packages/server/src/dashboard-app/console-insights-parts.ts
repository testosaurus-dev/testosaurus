import { el } from './dom';
import { buttonLink, emptyBlock, sevMeter, tag } from './ui';
import type { Severity } from './ui';
import { card, dataTable, disclosure } from './console-kit';
import { pathOf, plural } from './console-issue-model';
import type { ConsoleScreenContext } from './console-screen';
import { axisLabels, dayLabel, maxOf, NOT_ANALYSED_KEY, xLabels } from './console-insights-model';
import type { BreakdownRow, Series } from './console-insights-model';
import type { Insights } from './submissions-api';

const SVG_NS = 'http://www.w3.org/2000/svg';
const SLOT = 10;
const BAR_INSET = 1;
const BAR_WIDTH = 8;
const PLOT_HEIGHT = 100;
const GHOST_BARS = [3, 5, 4, 7, 6, 9, 5, 8, 12, 7, 6, 10, 14, 9, 7, 11, 8, 6, 9, 13, 10, 8, 12, 15, 11, 9, 7, 10, 13, 9];

function svg<K extends keyof SVGElementTagNameMap>(tagName: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tagName);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
  return node;
}

function navLink(className: string, href: string, label: string): HTMLAnchorElement {
  const link = el('a', { class: className, href, text: label });
  link.setAttribute('data-cx-nav', 'exact');
  return link;
}

function bars(series: Series, max: number, className: string): SVGSVGElement {
  const root = svg('svg', {
    class: 'cxo-chart-svg',
    viewBox: `0 0 ${Math.max(1, series.length) * SLOT} ${PLOT_HEIGHT}`,
    preserveAspectRatio: 'none',
    focusable: 'false'
  });
  for (const label of axisLabels(max)) {
    if (label.at > 0) root.append(svg('line', { class: 'cxo-chart-grid', x1: 0, x2: series.length * SLOT, y1: PLOT_HEIGHT - label.at * PLOT_HEIGHT, y2: PLOT_HEIGHT - label.at * PLOT_HEIGHT, 'vector-effect': 'non-scaling-stroke' }));
  }
  root.append(svg('line', { class: 'cxo-chart-base', x1: 0, x2: series.length * SLOT, y1: PLOT_HEIGHT, y2: PLOT_HEIGHT, 'vector-effect': 'non-scaling-stroke' }));
  series.forEach((day, index) => {
    if (day.count <= 0 || max <= 0) return;
    const height = (day.count / max) * PLOT_HEIGHT;
    root.append(svg('rect', { class: className, x: index * SLOT + BAR_INSET, y: PLOT_HEIGHT - height, width: BAR_WIDTH, height }));
  });
  return root;
}

export function volumeChart(series: Series, summary: string): HTMLElement {
  const max = maxOf(series);
  const plot = bars(series, max, 'cxo-chart-bar');
  plot.setAttribute('role', 'img');
  plot.setAttribute('aria-label', summary);
  const axis = el('div', { class: 'cxo-y', 'aria-hidden': 'true' });
  for (const label of axisLabels(max)) {
    const node = el('span', { class: 'cxo-y-label', text: String(label.value) });
    node.style.setProperty('--at', `${Math.round(label.at * 1000) / 10}%`);
    axis.append(node);
  }
  const frame = el('div', { class: 'cxo-chart-plot' }, [axis]);
  frame.append(plot);
  const dates = el('div', { class: 'cxo-x', 'aria-hidden': 'true' }, xLabels(series).map((label) => el('span', { class: 'cxo-x-label', text: label })));
  return el('figure', { class: 'cxo-chart' }, [frame, dates]);
}

export function dailyTable(series: Series): HTMLElement {
  const table = dataTable({
    label: 'daily reports',
    columns: [
      { key: 'day', label: 'day', cell: (day) => dayLabel(day.date) },
      { key: 'count', label: 'reports', cell: (day) => String(day.count), align: 'end' }
    ],
    rows: series,
    empty: 'No days to show.',
    rowKey: (day) => day.date
  });
  return disclosure({ summary: 'view daily counts', children: [table] });
}

export function volumeCard(series: Series, summary: string, sparse: string | null): HTMLElement {
  const children: Node[] = [el('p', { class: 'cxo-summary', text: summary })];
  if (sparse) children.push(el('p', { class: 'cxo-sparse', text: sparse }));
  children.push(volumeChart(series, summary), dailyTable(series));
  return card({ heading: 'Reports per day', id: 'cxo-volume', level: 2, children });
}

function fillOf(width: number, className: string): HTMLElement {
  const fill = el('span', { class: `cxo-row-fill ${className}` });
  fill.style.setProperty('--w', `${width}%`);
  return el('span', { class: 'cxo-row-bar', 'aria-hidden': 'true' }, [fill]);
}

function rowParts(label: HTMLElement, row: BreakdownRow, fillClass: string): HTMLElement[] {
  return [el('span', { class: 'cxo-row-label' }, [label]), fillOf(row.width, fillClass), el('span', { class: 'cxo-row-count', text: String(row.count) })];
}

export function severityCard(rows: BreakdownRow[], ctx: ConsoleScreenContext): HTMLElement {
  const nodes = rows.map((row) => {
    if (row.key === NOT_ANALYSED_KEY) {
      const plain = el('div', { class: 'cxo-row cxo-row-plain' });
      plain.append(...rowParts(el('span', { class: 'cxo-row-name', text: 'not analysed' }), row, 'cxo-fill-muted'));
      return plain;
    }
    const link = el('a', { class: 'cxo-row', href: ctx.inboxHref({ severity: row.key, status: 'all' }) });
    link.setAttribute('data-cx-nav', 'exact');
    link.append(...rowParts(sevMeter(row.key as Severity), row, `cxo-fill-${row.key}`));
    return link;
  });
  return card({ heading: 'By severity', id: 'cxo-severity', level: 2, children: [el('div', { class: 'cxo-rows' }, nodes)] });
}

export function categoryCard(rows: BreakdownRow[], ctx: ConsoleScreenContext): HTMLElement {
  const children: Node[] = rows.length === 0
    ? [el('p', { class: 'cxo-muted', text: 'Nothing is categorised yet.' })]
    : [el('div', { class: 'cxo-rows' }, rows.map((row) => {
      const link = el('a', { class: 'cxo-row', href: ctx.inboxHref({ category: row.key, status: 'all' }) });
      link.setAttribute('data-cx-nav', 'exact');
      link.append(...rowParts(tag(row.key), row, 'cxo-fill-neutral'));
      return link;
    }))];
  return card({ heading: 'By category', id: 'cxo-category', level: 2, children });
}

export function pagesCard(urls: Insights['urls'], ctx: ConsoleScreenContext): HTMLElement {
  const children: Node[] = urls.length === 0
    ? [el('p', { class: 'cxo-muted', text: 'No pages yet.' })]
    : [el('div', { class: 'cxo-pages' }, urls.map((page) => el('div', { class: 'cxo-page-row' }, [
      el('span', { class: 'cxo-page-path', text: pathOf(page.url) ?? page.url }),
      el('span', { class: 'cxo-row-count', text: String(page.count) }),
      navLink('cxo-page-link', ctx.inboxHref({ url: page.url, status: 'all' }), 'open issues on this page →')
    ])))];
  return card({ heading: 'Top pages', id: 'cxo-pages', level: 2, children });
}

export function failuresLine(count: number, ctx: ConsoleScreenContext): HTMLElement {
  const line = el('p', { class: 'cxo-failures', text: `${plural(count, 'report')} couldn't be analysed · ` });
  line.append(navLink('cxo-failures-link', ctx.inboxHref({ display: 'reports', status: 'all' }), 'view reports →'));
  return line;
}

export function emptyInsights(ctx: ConsoleScreenContext): HTMLElement {
  const ghostSeries: Series = GHOST_BARS.map((count, index) => ({ date: String(index), count }));
  const peak = Math.max(...GHOST_BARS);
  const ghost = el('div', { class: 'cxo-ghost', 'aria-hidden': 'true' }, [el('p', { class: 'cxo-ghost-eyebrow', text: 'example' })]);
  ghost.append(bars(ghostSeries, peak, 'cxo-ghost-bar'));
  const action = buttonLink({ label: 'install the widget', href: ctx.href({ page: 'settings', section: 'install' }), variant: 'primary' });
  action.setAttribute('data-cx-nav', '');
  const block = emptyBlock({ heading: 'Insights appear after your first reports', body: 'Send a test report to see the first chart.', action });
  return el('div', { class: 'cxo-empty' }, [ghost, block]);
}
