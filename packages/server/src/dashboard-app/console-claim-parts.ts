import { signOut } from './api';
import { AUTH_TERMINAL_SCRIPT, buildCanvas, openFrontDoor } from './console-canvas';
import type { Canvas, FrontDoor } from './console-canvas';
import type { ConsoleSignedInHost } from './console-front';
import { el } from './dom';
import { shadow } from './state';
import { button, setButtonLoading } from './ui';

const INTERACTIVE = 'a, button, input, select, textarea, summary';
const TITLE_SUFFIX = ' · Testosaurus';

export interface PresentOptions {
  title: string;
  primary?: () => void;
  switchThen?: () => void;
}

export interface ClaimScreen {
  readonly host: ConsoleSignedInHost;
  fail(error: unknown): void;
  guarded(work: () => void | Promise<void>): () => void;
  setTitle(leaf: string): void;
  setNote(text: string | null): void;
  present(nodes: HTMLElement[], options: PresentOptions): void;
  replaceCanvas(next: Canvas, primary: () => void): void;
  action(label: string, run: () => void | Promise<void>): HTMLButtonElement;
  signOutThen(after: () => void): Promise<void>;
}

export async function runClaimScreen(host: ConsoleSignedInHost, begin: (screen: ClaimScreen) => Promise<void>): Promise<void> {
  const fail = (error: unknown): void => {
    if (!host.isLive()) return;
    console.error(error);
    host.fail();
  };
  const guarded =
    (work: () => void | Promise<void>) =>
    (): void => {
      try {
        const pending = work();
        if (pending) pending.catch(fail);
      } catch (error) {
        fail(error);
      }
    };

  let door: FrontDoor;
  let canvas: Canvas;
  let enter: (() => void) | null = null;

  const setTitle = (leaf: string): void => {
    document.title = `${leaf}${TITLE_SUFFIX}`;
  };

  const signOutThen = async (after: () => void): Promise<void> => {
    try {
      await signOut();
    } catch {
      if (host.isLive()) canvas.setNote("Couldn't sign out. Try again.", 'alert');
      return;
    }
    if (!host.isLive()) return;
    after();
    host.restart();
  };

  const switchLink = (after: () => void): HTMLElement => {
    const link = el('a', { href: '#', text: 'switch account' });
    link.addEventListener('click', (event) => {
      event.preventDefault();
      guarded(() => signOutThen(after))();
    });
    return el('span', {}, [el('span', { text: `not ${host.session.email}? ` }), link]);
  };

  const screen: ClaimScreen = {
    host,
    fail,
    guarded,
    setTitle,
    setNote: (text) => canvas.setNote(text),
    present(nodes, options) {
      setTitle(options.title);
      canvas.paper.replaceChildren(...nodes);
      canvas.setNote(null);
      canvas.setSwitchLink(options.switchThen ? switchLink(options.switchThen) : null);
      enter = options.primary ?? null;
      canvas.paper.querySelector<HTMLElement>('h1')?.focus();
    },
    replaceCanvas(next, primary) {
      door.show(next);
      canvas = next;
      enter = primary;
      canvas.paper.querySelector<HTMLElement>('h1')?.focus();
    },
    action(label, run) {
      const control = button({ label, variant: 'primary', size: 'large', hint: '⏎' });
      control.addEventListener('click', () => {
        if (control.getAttribute('aria-busy') === 'true') return;
        setButtonLoading(control, true);
        const done = (): void => setButtonLoading(control, false);
        try {
          const pending = run();
          if (pending) pending.then(done, (error: unknown) => {
            done();
            fail(error);
          });
          else done();
        } catch (error) {
          done();
          fail(error);
        }
      });
      return control;
    },
    signOutThen
  };

  const original = document.title;
  host.signal.addEventListener('abort', () => {
    document.title = original;
  }, { once: true });

  try {
    door = await openFrontDoor(host.signal);
    canvas = buildCanvas({ ink: 'auth' });
    door.show(canvas);
    canvas.terminal?.play(AUTH_TERMINAL_SCRIPT);
    shadow.addEventListener(
      'keydown',
      (event) => {
        const key = event as KeyboardEvent;
        if (key.key !== 'Enter' || key.defaultPrevented || !enter) return;
        const target = key.target as Element | null;
        if (target?.closest?.(INTERACTIVE)) return;
        key.preventDefault();
        guarded(enter)();
      },
      { signal: host.signal }
    );
    await begin(screen);
  } catch (error) {
    fail(error);
  }
}
