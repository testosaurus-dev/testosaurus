import { el } from './dom';
import { AuthError } from './http';
import type { ConsoleScreen, ConsoleScreenContext } from './console-screen';
import { categoryRows, isSparse, rangeOf, RANGES, severityRows, sparseNote, summaryOf, totalOf } from './console-insights-model';
import { categoryCard, emptyInsights, failuresLine, pagesCard, severityCard, volumeCard } from './console-insights-parts';
import { createLoadController } from './skeleton';
import { fetchInsights } from './submissions-api';
import type { Insights } from './submissions-api';
import { pageHeader, segmented } from './ui';

const SKELETON_ROWS = 3;

function content(data: Insights, days: number, ctx: ConsoleScreenContext): HTMLElement {
  const series = data.trend.series;
  const total = totalOf(series);
  if (total === 0 && data.total === 0) return emptyInsights(ctx);
  const page = el('div', { class: 'cxo-insights' });
  page.append(
    volumeCard(series, summaryOf(series, days), isSparse(total) ? sparseNote(total) : null),
    el('div', { class: 'cxo-pair' }, [severityCard(severityRows(data.bySeverity), ctx), categoryCard(categoryRows(data.byCategory), ctx)]),
    pagesCard(data.urls, ctx)
  );
  if (data.failures.length > 0) page.append(failuresLine(data.failures.length, ctx));
  return page;
}

export const insightsScreen: ConsoleScreen = {
  needsProject: true,
  mount(ctx: ConsoleScreenContext) {
    const projectId = ctx.projectId;
    if (!projectId) return;
    let days = rangeOf(new URLSearchParams(window.location.search).get('days'));
    let authReported = false;
    const range = segmented({
      label: 'range',
      options: RANGES.map((value) => ({ value: String(value), label: `${value} days` })),
      value: String(days),
      onChange: (value) => {
        days = rangeOf(value);
        ctx.setParams({ days: String(days) }, 'replace');
        void controller.run();
      }
    });
    const body = el('div', { class: 'cxo-body' });
    ctx.screen.append(el('div', { class: 'cxo-page' }, [pageHeader({ title: 'insights', scope: ctx.appName ? ctx.appName.toLowerCase() : undefined, actions: range.root }), body]));

    const controller = createLoadController<Insights>({
      container: body,
      shape: 'settings',
      rows: SKELETON_ROWS,
      loadingLabel: 'Loading insights',
      failureText: 'Could not load insights.',
      load: async () => {
        const asked = days;
        try {
          return await fetchInsights(asked, projectId);
        } catch (error) {
          if (!(error instanceof AuthError)) throw error;
          if (!authReported) {
            authReported = true;
            ctx.onAuthError();
          }
          return new Promise<never>(() => undefined);
        }
      },
      render: (data) => body.replaceChildren(content(data, data.trend.days || days, ctx))
    });
    void controller.run();
    return { destroy: () => controller.dispose() };
  }
};
