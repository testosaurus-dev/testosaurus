import { ellipsize } from './console-setup-agent-state';
import type { FirstReportFacts } from './console-setup-flow';
import type { ConsoleScreenContext } from './console-screen';
import { el } from './dom';
import { momentCard } from './moment';
import { button } from './ui';

export interface SetupMoment {
  element: HTMLElement;
  heading: HTMLElement;
  announcement: string;
  primary(): void;
}

export interface SetupMomentOptions {
  ctx: ConsoleScreenContext;
  facts: FirstReportFacts;
  appId: string | null;
  appName: string | null;
  agentCollected(): boolean;
  openIt(): void;
  startAgentPath(): void;
  dismiss(): void;
}

const BODY_TITLE_MAX = 80;
const FALLBACK_APP = 'your app';

function firstReportMarkerKey(appId: string): string {
  return `testosaurus.firstReportSeen.${appId}`;
}

export function rememberFirstReportSeen(appId: string): void {
  try {
    window.localStorage.setItem(firstReportMarkerKey(appId), 'seen');
  } catch {
    return;
  }
}

function momentBody(facts: FirstReportFacts, appName: string | null): string {
  if (facts.severity && facts.category && facts.title) return `Testo sorted it: ${facts.severity} ${facts.category}, “${ellipsize(facts.title, BODY_TITLE_MAX)}”.`;
  return `Your first report from ${appName ?? FALLBACK_APP} is in.`;
}

function fixLineFor(issueId: string): string {
  return `Fix Testosaurus issue ${issueId} and record the fix with record_fix.`;
}

function agentConnected(ctx: ConsoleScreenContext, collected: boolean): boolean {
  if (collected) return true;
  const agent = ctx.status.snapshot().agent;
  return agent !== null && agent.kind !== 'none';
}

async function copyFixLine(ctx: ConsoleScreenContext, issueId: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(fixLineFor(issueId));
    if (ctx.isCurrent()) ctx.toast('copied the line for claude code', 'done');
  } catch {
    if (ctx.isCurrent()) ctx.toast("Couldn't copy the line.", 'error');
  }
}

export function buildSetupMoment(options: SetupMomentOptions): SetupMoment {
  const { ctx, facts } = options;
  const open = button({ label: 'Open it', hint: ctx.keys.singleKeysEnabled() ? '⏎' : undefined, variant: 'ink-primary', onClick: () => options.openIt() });
  const actions: HTMLElement[] = [open];
  if (facts.issueId !== null) {
    const issueId = facts.issueId;
    actions.push(button({
      label: 'Let Claude Code fix it',
      variant: 'ink-secondary',
      onClick: () => {
        if (!agentConnected(ctx, options.agentCollected())) {
          options.startAgentPath();
          return;
        }
        void copyFixLine(ctx, issueId);
      }
    }));
  }
  const card = momentCard({
    pose: 'big-find',
    eyebrow: 'first report',
    headline: 'First report in.',
    body: momentBody(facts, options.appName),
    actions,
    signal: true,
    onDismiss: () => options.dismiss()
  });
  const heading = card.element.querySelector<HTMLElement>('.moment-headline')!;
  heading.setAttribute('tabindex', '-1');
  const element = el('div', { class: 'cxp-moment' }, [card.element]);
  return { element, heading, announcement: card.announcement, primary: () => options.openIt() };
}
