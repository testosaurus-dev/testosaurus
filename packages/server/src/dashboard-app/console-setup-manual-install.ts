import { authHeading } from './console-canvas';
import { consoleFailureText } from './console-form';
import { el } from './dom';
import { AuthError } from './http';
import { NPM_SDK_PUBLISHED, snippets } from './installation';
import { createToken, listTokens } from './keys-api';
import { getSdkVersion } from './misc-api';
import { focusHeading, footerLinks, stepBody } from './console-setup-manual-model';
import type { ManualRun } from './console-setup-manual-model';
import { skeletonBlock } from './skeleton';
import { button, codeBlock, field, tabs } from './ui';
import type { PanelTabItem } from './ui';

const TOKEN_NAME = 'Web application';
const NPM_INSTALL = 'npm install testosaurus-sdk';

async function usableToken(projectId: string): Promise<string> {
  const listed = await listTokens(projectId);
  const existing = listed.items.find((item) => !item.revoked_at && item.token);
  if (existing) return existing.token;
  return (await createToken(projectId, TOKEN_NAME)).token;
}

export function renderInstallStep(run: ManualRun, signal: AbortSignal): void {
  const project = run.project;
  if (project === null) {
    run.go('name');
    return;
  }
  const heading = authHeading('add the widget');
  const slot = el('div', { class: 'cxq-install' });
  stepBody(run, heading, slot, footerLinks(run));
  focusHeading(heading);

  const paint = (token: string, version: { url: string }): void => {
    const source = snippets(token, version, project.domains);
    const tokenField = field({
      id: 'cxq-token',
      label: 'app token · safe to ship in your page',
      value: token,
      readOnly: true,
      copyLabel: 'copy token'
    });
    const panels: Record<string, HTMLElement> = {
      paste: el('div', { class: 'cxq-panel cxq-panel-paste' }, [codeBlock({ code: source.script, ariaLabel: 'install snippet', copyLabel: 'copy snippet' })]),
      agent: el('div', { class: 'cxq-panel cxq-panel-agent' }, [codeBlock({ code: source.agent, ariaLabel: 'agent install prompt', copyLabel: 'copy prompt' })])
    };
    const instead = button({ label: 'Let Claude Code do the whole setup', variant: 'link', onClick: () => run.host.choosePath('agent') });
    const agentLine = el('p', { class: 'cxq-agent-line' });
    agentLine.append(instead);
    panels.agent.append(agentLine);
    const items: PanelTabItem[] = [
      { id: 'paste', label: 'paste it yourself' },
      { id: 'agent', label: 'ask your coding agent' }
    ];
    if (NPM_SDK_PUBLISHED && source.npm) {
      items.push({ id: 'npm', label: 'npm' });
      panels.npm = el('div', { class: 'cxq-panel' }, [
        codeBlock({ code: NPM_INSTALL, ariaLabel: 'npm install command', copyLabel: 'copy command' }),
        codeBlock({ code: source.npm, ariaLabel: 'npm initialization', copyLabel: 'copy snippet' })
      ]);
    }
    const control = tabs({ kind: 'panels', label: 'install method', idPrefix: 'cxq-install', items, panels, selected: 'paste' });
    const next = button({ label: 'Next: send a test report', hint: '⏎', variant: 'primary', onClick: () => run.go('verify') });
    slot.replaceChildren(tokenField.root, control.root, ...items.map((item) => panels[item.id]), next);
  };

  const load = async (): Promise<void> => {
    slot.replaceChildren(skeletonBlock('settings', 2));
    try {
      const token = await usableToken(project.id);
      const version = await getSdkVersion();
      if (signal.aborted) return;
      paint(token, version);
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof AuthError) {
        run.host.ctx.onAuthError();
        return;
      }
      const alert = el('p', { class: 'cxq-failure', role: 'alert', text: `Couldn't prepare the snippet. Your app is saved. ${consoleFailureText(error)}` });
      slot.replaceChildren(alert, button({ label: 'try again', variant: 'secondary', onClick: () => void load() }));
    }
  };
  void load();
}
