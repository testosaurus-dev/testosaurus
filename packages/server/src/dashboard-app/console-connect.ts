import { signOut } from './api';
import { lookupConnect } from './connect-api';
import type { ConnectLookup, ConnectPendingLookup, ConnectSettledLookup } from './connect-api';
import { clearConnectRequest, formatUserCode, readConnectRequest, storeConnectCode } from './connect-state';
import type { ConnectClient } from './connect-state';
import { buildCanvas, openFrontDoor } from './console-canvas';
import type { Canvas } from './console-canvas';
import { renderApproval } from './console-connect-approval';
import { renderCodeEntry } from './console-connect-code';
import type { CodeFailure } from './console-connect-code';
import { renderLoadError, renderLoading } from './console-connect-code-states';
import type { ConnectFlow, ConnectResultState } from './console-connect-flow';
import { closedLookupText, lookupFailure } from './console-connect-logic';
import { readOpened, recordOpened, requestLines, waitingLine } from './console-connect-logic-ink';
import { renderConnectResult } from './console-connect-result';
import { takeQueuedConsoleToast } from './console-front';
import type { ConsoleSignedInHost } from './console-front';
import { consoleFailureText } from './console-form';
import { el } from './dom';
import { AuthError } from './http';

const TERMINAL_TITLE = '~/your-app — claude';
const TERMINAL_EYEBROW = 'live · this request';
const TITLE_SUFFIX = ' · Testosaurus';

class ConnectRouter implements ConnectFlow {
  private state: AbortController | null = null;
  private generation = 0;
  private waitingId: string | null = null;
  private card: { code: string; client: ConnectClient | null } | null = null;
  private readonly opened = new Map<string, string>();

  constructor(readonly host: ConsoleSignedInHost, readonly canvas: Canvas) {}

  setTitle(leaf: string): void {
    document.title = `${leaf}${TITLE_SUFFIX}`;
  }

  isLive(): boolean {
    return this.host.isLive();
  }

  fail(error: unknown): void {
    console.error(error);
    this.host.fail();
  }

  showResult(state: ConnectResultState): void {
    const signal = this.begin();
    this.canvas.terminal?.setTitle(TERMINAL_TITLE, TERMINAL_EYEBROW);
    this.canvas.paper.replaceChildren();
    try {
      renderConnectResult(this, state, signal);
    } catch (error) {
      this.fail(error);
    }
  }

  enterCode(): void {
    storeConnectCode(null);
    this.card = null;
    this.canvas.terminal?.clear();
    this.showCodeEntry('', null);
  }

  stop(): void {
    this.state?.abort();
  }

  mountSwitchLink(): void {
    const link = el('button', { class: 'cxn-switch', id: 'cxn-switch', text: 'switch account' });
    link.setAttribute('type', 'button');
    link.addEventListener('click', () => {
      if (link.disabled) return;
      link.disabled = true;
      signOut().then(
        () => this.host.restart(),
        (error: unknown) => {
          link.disabled = false;
          this.canvas.setNote(consoleFailureText(error), 'alert');
        }
      );
    });
    this.canvas.setSwitchLink(el('span', { class: 'cxn-switch-line' }, [el('span', { text: `not ${this.host.session.email}? ` }), link]));
  }

  async start(note: string | null): Promise<void> {
    const code = readConnectRequest()?.code ?? null;
    if (code === null) {
      this.showCodeEntry('', null);
      this.canvas.setNote(note, 'status');
      return;
    }
    await this.load(code, note);
  }

  private begin(): AbortSignal {
    this.state?.abort();
    const controller = new AbortController();
    this.state = controller;
    this.generation += 1;
    this.canvas.setNote(null);
    this.canvas.element.removeAttribute('data-cxn-wide');
    this.canvas.foot.replaceChildren();
    this.canvas.foot.removeAttribute('data-sticky');
    if (this.waitingId !== null) {
      this.canvas.terminal?.remove(this.waitingId);
      this.waitingId = null;
    }
    return controller.signal;
  }

  private openDashboard(): void {
    clearConnectRequest();
    this.host.restart();
  }

  private showCodeEntry(prefill: string, failure: CodeFailure | null): void {
    this.begin();
    this.canvas.terminal?.setTitle(TERMINAL_TITLE, null);
    this.canvas.terminal?.clear();
    this.canvas.terminal?.append({ glyph: '…', text: 'waiting for a code' });
    try {
      renderCodeEntry({ flow: this, prefill, failure, lookup: (code) => this.lookupOnce(code, null), openDashboard: () => this.openDashboard() });
    } catch (error) {
      this.fail(error);
    }
  }

  private showLoadError(code: string): void {
    this.begin();
    this.setTitle('Something went wrong');
    try {
      renderLoadError({ paper: this.canvas.paper, retry: () => this.load(code, null), openDashboard: () => this.openDashboard() });
    } catch (error) {
      this.fail(error);
    }
  }

  private async load(code: string, notice: string | null): Promise<void> {
    try {
      this.begin();
      renderLoading(this.canvas.paper);
      const failure = await this.lookupOnce(code, notice);
      if (failure) this.showCodeEntry(code, failure);
    } catch (error) {
      this.fail(error);
    }
  }

  private async lookupOnce(code: string, notice: string | null): Promise<CodeFailure | null> {
    this.generation += 1;
    const mine = this.generation;
    let lookup: ConnectLookup;
    try {
      lookup = await lookupConnect(formatUserCode(code));
    } catch (error) {
      return this.lookupFailed(error, code, mine);
    }
    if (mine !== this.generation || !this.isLive()) return null;
    try {
      return this.route(lookup, code, notice);
    } catch (error) {
      this.fail(error);
      return null;
    }
  }

  private lookupFailed(error: unknown, code: string, mine: number): CodeFailure | null {
    if (error instanceof AuthError) {
      this.host.restart();
      return null;
    }
    if (mine !== this.generation || !this.isLive()) return null;
    const failure = lookupFailure(error);
    switch (failure.kind) {
      case 'field':
        return { field: failure.text, alert: null };
      case 'alert':
        return { field: null, alert: failure.text };
      case 'member':
        this.showResult({ kind: 'member' });
        return null;
      case 'failed':
        this.showLoadError(code);
        return null;
    }
  }

  private route(lookup: ConnectLookup, code: string, notice: string | null): CodeFailure | null {
    switch (lookup.status) {
      case 'pending':
        this.showCard(lookup, code, notice);
        return null;
      case 'approved':
      case 'consumed':
        this.showSettled(lookup, code);
        return null;
      case 'denied':
        this.showResult({ kind: 'denied', client: readConnectRequest()?.agent ?? null });
        return null;
      case 'expired':
        if (this.card?.code === code) {
          this.showResult({ kind: 'expired', client: this.card.client });
          return null;
        }
        return { field: closedLookupText(lookup.status), alert: null };
      case 'unavailable':
        if (this.card?.code === code) {
          this.showResult({ kind: 'unavailable' });
          return null;
        }
        return { field: closedLookupText(lookup.status), alert: null };
      default:
        this.showLoadError(code);
        return null;
    }
  }

  private showCard(lookup: ConnectPendingLookup, code: string, notice: string | null): void {
    const signal = this.begin();
    this.canvas.setNote(notice, 'status');
    const terminal = this.canvas.terminal;
    terminal?.setTitle(TERMINAL_TITLE, TERMINAL_EYEBROW);
    this.card = { code, client: lookup.client };
    const openedAt = recordOpened(code, this.opened, Date.now());
    try {
      renderApproval({ flow: this, lookup, signal, reload: (next) => void this.load(code, next) });
    } catch (error) {
      this.fail(error);
      return;
    }
    terminal?.clear();
    for (const line of requestLines({ code, client: lookup.client, createdAt: lookup.createdAt, openedAt })) terminal?.append(line);
    this.waitingId = terminal?.append(waitingLine(code, lookup.createdAt)) ?? null;
  }

  private showSettled(lookup: ConnectSettledLookup, code: string): void {
    const client: ConnectClient | null = lookup.client ?? readConnectRequest()?.agent ?? null;
    const terminal = this.canvas.terminal;
    terminal?.clear();
    for (const line of requestLines({ code, client, createdAt: lookup.createdAt ?? null, openedAt: readOpened(code, this.opened) })) terminal?.append(line);
    if (lookup.status === 'approved') {
      this.showResult({
        kind: 'approved',
        requestId: lookup.requestId,
        code: formatUserCode(code),
        client,
        project: lookup.project,
        approvedAt: lookup.approvedAt ?? null,
        expiresAt: lookup.expiresAt ?? null,
        domains: lookup.domains ?? [],
        approvedHere: false
      });
      return;
    }
    this.showResult({ kind: 'already-connected', client, project: lookup.project });
  }
}

async function run(host: ConsoleSignedInHost): Promise<void> {
  const original = document.title;
  try {
    const door = await openFrontDoor(host.signal);
    const queued = takeQueuedConsoleToast();
    const canvas = buildCanvas({ ink: 'live', art: 'keymaster', terminalTitle: TERMINAL_TITLE });
    canvas.element.classList.add('cxn-canvas');
    canvas.terminal?.setTitle(TERMINAL_TITLE, null);
    door.show(canvas);
    const router = new ConnectRouter(host, canvas);
    host.signal.addEventListener('abort', () => {
      router.stop();
      document.title = original;
    }, { once: true });
    router.mountSwitchLink();
    await router.start(queued?.message ?? null);
  } catch (error) {
    if (!host.isLive()) return;
    console.error(error);
    host.fail();
  }
}

export function mountConsoleConnect(host: ConsoleSignedInHost): boolean {
  void run(host);
  return true;
}
