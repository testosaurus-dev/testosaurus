import { authHeading } from './console-canvas';
import type { SetupPath } from './console-setup-flow';
import { el } from './dom';
import { plural } from './console-issue-model';
import { buttonLink } from './ui';

export interface ChooseOptions {
  billingHref: string;
  limit(): { limit: number; usable: boolean } | null;
  subscribe(listener: () => void): () => void;
  onChoose(path: SetupPath): void;
}

export interface ChooseView {
  heading: HTMLElement;
  destroy(): void;
}

const BODY = 'Your coding agent can do the whole setup with one approval from you: create the app here, add the widget and connect itself.';
const BODY_AT_LIMIT = 'Your coding agent can finish the setup with one approval from you: it uses the app you already have, adds the widget and connects itself.';
const BODY_AT_LIMIT_MANY = 'Your coding agent can finish the setup with one approval from you: it uses one of the apps you already have, adds the widget and connects itself.';
const AGENT_TITLE = 'Let Claude Code do it';
const AGENT_TITLE_AT_LIMIT = 'Connect your agent';
const AGENT_BODY = "Paste one line into Claude Code in your app's folder. It opens an approval page here; approve it, and it adds the widget and connects itself with a triage key. Works with Codex and other agents that can run curl too.";
const AGENT_AT_LIMIT_BODY = "Paste one line into Claude Code in your app's folder. It opens an approval page here; approve it, and it connects to the app you already have, adds the widget and gets a triage key.";
const AGENT_AT_LIMIT_BODY_MANY = "Paste one line into Claude Code in your app's folder. It opens an approval page here; approve it, and it connects to one of the apps you already have, adds the widget and gets a triage key.";
const MANUAL_BODY = 'Name your app, add its address and paste one script tag. You can connect your agent later.';

interface OptionParts {
  node: HTMLButtonElement;
  titleText: Text;
  body: HTMLElement;
}

function optionButton(options: { id: string; title: string; body: string; tag?: string; primary: boolean; onClick: () => void }): OptionParts {
  const titleText = document.createTextNode(options.title);
  const title = el('span', { class: 'cxp-option-title', id: `${options.id}-title` });
  title.append(titleText);
  if (options.tag) title.append(el('span', { class: 'cxp-option-tag', text: options.tag }));
  const body = el('span', { class: 'cxp-option-body', id: `${options.id}-body`, text: options.body });
  const node = el('button', { class: options.primary ? 'cxp-option cxp-option-primary' : 'cxp-option', id: options.id }, [title, body]);
  node.setAttribute('type', 'button');
  node.setAttribute('aria-labelledby', title.id);
  node.setAttribute('aria-describedby', body.id);
  if (options.primary) node.setAttribute('data-primary', 'true');
  node.addEventListener('click', options.onClick);
  return { node, titleText, body };
}

export function renderChoose(root: HTMLElement, options: ChooseOptions): ChooseView {
  const heading = authHeading('add testosaurus to your app', 'setup');
  const agent = optionButton({ id: 'cxp-option-agent', title: AGENT_TITLE, tag: '[recommended]', body: AGENT_BODY, primary: true, onClick: () => options.onChoose('agent') });
  const manual = optionButton({ id: 'cxp-option-manual', title: 'Set it up myself', body: MANUAL_BODY, primary: false, onClick: () => options.onChoose('manual') });
  const intro = el('p', { class: 'cxp-body', text: BODY });
  const limit = el('p', { class: 'cxp-limit' });
  limit.setAttribute('role', 'status');

  const setReached = (reached: ReturnType<ChooseOptions['limit']>): void => {
    const agentOpen = reached === null || reached.usable;
    const atLimit = reached !== null && reached.usable;
    const many = atLimit && reached.limit > 1;
    manual.node.disabled = reached !== null;
    manual.node.classList.toggle('cxp-option-off', reached !== null);
    agent.node.disabled = !agentOpen;
    agent.node.classList.toggle('cxp-option-off', !agentOpen);
    agent.titleText.data = atLimit ? AGENT_TITLE_AT_LIMIT : AGENT_TITLE;
    agent.body.textContent = !atLimit ? AGENT_BODY : many ? AGENT_AT_LIMIT_BODY_MANY : AGENT_AT_LIMIT_BODY;
    intro.textContent = !atLimit ? BODY : many ? BODY_AT_LIMIT_MANY : BODY_AT_LIMIT;
  };

  const showLimit = (): void => {
    const reached = options.limit();
    setReached(reached);
    if (reached === null) {
      limit.replaceChildren();
      return;
    }
    const plans = buttonLink({ label: 'see plans ↗', href: options.billingHref, variant: 'link', external: true });
    const text = reached.usable
      ? `You've reached your plan's limit of ${plural(reached.limit, 'app')}, so your agent connects to ${reached.limit > 1 ? 'one of the apps' : 'the app'} you already have.`
      : `You've reached your plan's limit of ${plural(reached.limit, 'app')}, and every app is archived. Unarchive one to continue.`;
    limit.replaceChildren(el('span', { class: 'cxp-limit-text', text }), ' ', plans);
  };
  showLimit();

  root.replaceChildren(heading, intro, el('div', { class: 'cxp-options' }, [agent.node, manual.node]), limit);
  const off = options.subscribe(showLimit);
  return { heading: heading.querySelector<HTMLElement>('h1')!, destroy: off };
}
