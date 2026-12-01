import type { IssueActions, IssueDetailHost, IssuePaneOptions } from './console-issue-detail';
import { createIssueViewController } from './console-issue-view';
import type { FetchResult, IssueViewController } from './console-issue-view';
import { serverSideHint } from './console-inbox-failure';
import { DEFAULT_LOAD_HINT, loadErrorBlock } from './skeleton';
import type { LoadErrorBlock } from './skeleton';
import type { PaneProvider } from './split-pane';
import { button } from './ui';

export function buildPaneProvider(host: IssueDetailHost, actions: IssueActions, options: IssuePaneOptions): PaneProvider {
  return {
    label: (id) => options.labelOf(id),
    render: async (id, slots, signal) => {
      slots.header.append(button({ label: 'open full page', variant: 'ghost', size: 'dense', onClick: () => options.openFullPage(id) }));
      signal.addEventListener('abort', () => options.onView(null), { once: true });
      let controller: IssueViewController | null = null;
      const syncBar = (): void => {
        const shown = controller?.view.displayId();
        if (!shown) return;
        const idNode = slots.header.querySelector('.cx-pane-id');
        if (idNode && idNode.textContent !== shown) idNode.textContent = shown;
        slots.header.closest('aside')?.setAttribute('aria-label', `Issue ${shown}`);
      };
      controller = createIssueViewController({
        layout: 'pane',
        submissionId: id,
        label: options.labelOf(id),
        host,
        actions,
        regions: { heading: slots.heading, content: slots.body, side: null, footer: slots.footer },
        signal,
        close: () => options.close(),
        onShown: syncBar
      });
      let loading = false;
      let errorBlock: LoadErrorBlock | null = null;
      const show = async (): Promise<void> => {
        if (loading) return;
        loading = true;
        errorBlock?.setRetrying(true);
        slots.body.setAttribute('aria-busy', 'true');
        let result: FetchResult;
        try {
          result = await controller.load();
        } catch (error) {
          loading = false;
          slots.body.removeAttribute('aria-busy');
          if (signal.aborted) return;
          const reported = errorBlock !== null;
          controller.markFailed();
          if (!reported) options.onView(controller.view);
          errorBlock = loadErrorBlock({ failureText: `Couldn't load ${options.labelOf(id)}.`, hintText: serverSideHint(error) ?? DEFAULT_LOAD_HINT }, () => void show());
          slots.body.replaceChildren(errorBlock.element);
          return;
        }
        loading = false;
        slots.body.removeAttribute('aria-busy');
        if (signal.aborted) return;
        errorBlock = null;
        slots.body.replaceChildren();
        controller.apply(result);
        options.onView(controller.view);
      };
      await show();
    }
  };
}
