import { approveConnect, denyConnect } from './connect-api';
import type { ConnectPendingLookup } from './connect-api';
import { formatUserCode, normalizeUserCode } from './connect-state';
import { authHeading } from './console-canvas';
import { buildApprovalBar, buildAllowButton } from './console-connect-approval-bar';
import { buildApps } from './console-connect-approval-apps';
import { buildHosts } from './console-connect-approval-hosts';
import { chosenProject, createModel } from './console-connect-approval-model';
import { focusHeading } from './console-connect-code-states';
import { CONFIRM_LABEL, approveBody, approveFailure, denyFailure, mismatchLead, originParts, submitState } from './console-connect-logic';
import type { CardFailure, SubmitState } from './console-connect-logic';
import type { ConnectFlow } from './console-connect-flow';
import { guardedForm } from './console-form';
import { el } from './dom';
import { AuthError } from './http';
import { icon, setButtonDisabled, setButtonLoading } from './ui';

const SAFETY = 'Only allow this if you started it yourself, in your own terminal, in the last few minutes. If someone sent you this link, deny it.';
const GETS = " it can read issues and reports in all your apps and record fixes. It can't change settings, delete data or spend credit.";
const CHECK_LINE = 'Check that your terminal shows this code:';
const ORIGIN_TICK_MS = 30_000;
const ENTER_ARM_MS = 1000;
const EXPIRY_GRACE_MS = 1000;
const MAX_TIMER_MS = 2_147_000_000;
const INTERACTIVE = 'input, textarea, select, button, a, summary, [contenteditable], [role="button"]';

export interface ApprovalProps {
  flow: ConnectFlow;
  lookup: ConnectPendingLookup;
  signal: AbortSignal;
  reload(notice: string | null): void;
}

function legendOnly(text: string): HTMLLegendElement {
  return el('legend', { class: 'cxn-legend' }, [el('span', { class: 'cxn-legend-name', text })]);
}

export function renderApproval(props: ApprovalProps): void {
  const { flow, lookup, signal } = props;
  const host = flow.host;
  const model = createModel(lookup);
  const shownCode = formatUserCode(normalizeUserCode(lookup.code) ?? lookup.code);
  const lowerWho = model.who.toLowerCase();
  let approving = false;
  let denying = false;
  const confirmBox = el('input', { type: 'checkbox', id: 'cxn-confirm' });
  confirmBox.addEventListener('change', () => {
    model.confirmed = confirmBox.checked;
    sync();
  });

  const safetyText = el('p', { class: 'cxn-safety-text', id: 'cxn-safety-text', text: SAFETY });
  const safetyIcon = el('span', { class: 'ui-notice-icon' }, []);
  safetyIcon.append(icon('alert', 16));
  const safety = el('div', { class: 'ui-notice cxn-safety' }, [safetyIcon, el('div', { class: 'cxn-safety-body' }, [safetyText])]);

  const showWarning = (focus: boolean): void => {
    if (safety.id === '') {
      safety.id = 'cxn-warning';
      safety.setAttribute('role', 'group');
      safety.setAttribute('aria-label', 'Check where this request came from');
      safetyText.textContent = `${mismatchLead(lookup)} ${SAFETY}`;
      confirmBox.setAttribute('aria-describedby', 'cxn-safety-text');
      safety.querySelector('.cxn-safety-body')!.append(el('label', { class: 'cxn-check-label' }, [confirmBox, el('span', { text: CONFIRM_LABEL })]));
    }
    if (focus) confirmBox.focus();
  };

  const allow = buildAllowButton();
  const apps = buildApps(model, () => sync());
  const hosts = buildHosts(model, () => sync());
  const gets = el('fieldset', { class: 'cxn-fieldset cxn-gets' }, [
    legendOnly(`what ${lowerWho} gets`),
    el('p', { class: 'cxn-gets-text' }, [el('strong', { text: 'A triage key:' }), el('span', { text: GETS })])
  ]);
  const settle = (failure: CardFailure): void => {
    switch (failure.kind) {
      case 'member':
        flow.showResult({ kind: 'member' });
        return;
      case 'restart':
        host.restart();
        return;
      case 'reload':
        props.reload(failure.notice);
        return;
      case 'confirm-location':
        model.needsConfirm = true;
        model.confirmed = false;
        confirmBox.checked = false;
        showWarning(true);
        sync();
        return;
      case 'alert':
        guarded.setAlert(failure.text);
        return;
    }
  };

  const guarded = guardedForm({
    fields: [],
    controls: [apps, hosts.node, gets],
    submit: allow,
    id: 'cxn-card',
    ariaLabel: `Allow ${model.who} to connect?`,
    successText: null,
    onAuthError: () => host.restart(),
    onSubmit: async () => {
      if (currentState().blocked) return;
      approving = true;
      sync();
      try {
        const approved = await approveConnect(approveBody({
          code: shownCode,
          choice: model.choice,
          name: model.name,
          hosts: model.hosts,
          needsConfirm: model.needsConfirm,
          confirmed: model.confirmed,
          userId: host.session.id
        }));
        if (signal.aborted) return;
        flow.showResult({
          kind: 'approved',
          requestId: approved.requestId,
          code: shownCode,
          client: lookup.client,
          project: { id: approved.project.id, name: approved.project.name },
          approvedAt: new Date().toISOString(),
          expiresAt: lookup.expiresAt,
          domains: approved.domains,
          approvedHere: true
        });
      } catch (error) {
        if (error instanceof AuthError) throw error;
        if (!signal.aborted) settle(approveFailure(error));
      } finally {
        approving = false;
        if (!signal.aborted) sync();
      }
    }
  });

  const bar = buildApprovalBar({ email: host.session.email, allow, alert: guarded.alert, onDeny: () => void deny() });

  const currentState = (): SubmitState => submitState({ mode: model.mode, choice: model.choice, project: chosenProject(model), hosts: model.hosts, needsConfirm: model.needsConfirm, confirmed: model.confirmed });

  const sync = (): void => {
    hosts.refresh();
    const state = currentState();
    bar.setReason(state.hint);
    setButtonDisabled(allow, state.blocked || denying);
    setButtonDisabled(bar.deny, approving);
  };

  const deny = async (): Promise<void> => {
    if (approving || denying) return;
    denying = true;
    guarded.setAlert(null);
    setButtonLoading(bar.deny, true);
    sync();
    try {
      await denyConnect(shownCode, host.session.id);
      if (signal.aborted) return;
      flow.showResult({ kind: 'denied', client: lookup.client });
    } catch (error) {
      if (error instanceof AuthError) {
        host.restart();
        return;
      }
      if (!signal.aborted) settle(denyFailure(error));
    } finally {
      denying = false;
      setButtonLoading(bar.deny, false);
      if (!signal.aborted) sync();
    }
  };

  const submit = (): void => {
    if (approving || denying || allow.getAttribute('aria-disabled') === 'true' || allow.getAttribute('aria-busy') === 'true') return;
    guarded.root.requestSubmit();
  };
  allow.addEventListener('click', submit);

  const enterArmedAt = performance.now() + ENTER_ARM_MS;
  window.addEventListener('keydown', (event) => {
    if (!flow.isLive() || !flow.canvas.element.isConnected) return;
    if (event.key !== 'Enter' || event.repeat || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (performance.now() < enterArmedAt) return;
    const origin = event.composedPath()[0] ?? event.target;
    if (origin instanceof Element && origin.closest(INTERACTIVE)) return;
    event.preventDefault();
    submit();
  }, { signal });

  guarded.root.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault();
  });

  const originNode = el('p', { class: 'cxn-origin', id: 'cxn-origin' });
  const paintOrigin = (): void => {
    const nodes: Array<Node | string> = [];
    originParts(lookup, Date.now()).forEach((part, index) => {
      if (index > 0) nodes.push(' · ');
      nodes.push(el('span', { class: part.device ? 'cxn-origin-part cxn-origin-device' : 'cxn-origin-part', text: part.text }));
    });
    originNode.replaceChildren(...nodes);
  };
  paintOrigin();
  const timer = window.setInterval(() => {
    if (flow.isLive()) paintOrigin();
  }, ORIGIN_TICK_MS);
  signal.addEventListener('abort', () => window.clearInterval(timer), { once: true });

  const untilExpiry = Date.parse(lookup.expiresAt) - Date.now();
  if (Number.isFinite(untilExpiry) && untilExpiry > 0 && untilExpiry < MAX_TIMER_MS) {
    const expiry = window.setTimeout(() => {
      if (flow.isLive() && !approving && !denying) props.reload(null);
    }, untilExpiry + EXPIRY_GRACE_MS);
    signal.addEventListener('abort', () => window.clearTimeout(expiry), { once: true });
  }

  if (model.needsConfirm) showWarning(false);

  flow.setTitle(`Allow ${model.who} to connect?`);
  flow.canvas.element.setAttribute('data-cxn-wide', '');
  flow.canvas.paper.replaceChildren(
    authHeading(`allow ${lowerWho} to connect?`, 'agent access request'),
    el('p', { class: 'cxn-check', text: CHECK_LINE }),
    el('div', { class: 'cxn-code-box' }, [el('strong', { class: 'cxn-code', id: 'cxn-code', text: shownCode }), originNode]),
    safety,
    guarded.root
  );
  flow.canvas.foot.replaceChildren(bar.element);
  flow.canvas.foot.setAttribute('data-sticky', '');
  sync();
  focusHeading(flow.canvas.paper);
}
