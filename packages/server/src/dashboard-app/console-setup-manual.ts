import { stepStrip } from './console-canvas';
import type { StepCell } from './console-canvas';
import type { SetupHost } from './console-setup-flow';
import { renderInstallStep } from './console-setup-manual-install';
import { renderNameStep } from './console-setup-manual-name';
import type { ManualRun, ManualStep } from './console-setup-manual-model';
import { renderVerifyStep } from './console-setup-manual-verify';

const STEPS: ReadonlyArray<{ id: ManualStep; label: string }> = [
  { id: 'name', label: '1 name' },
  { id: 'install', label: '2 install' },
  { id: 'verify', label: '3 verify' }
];

function cells(current: ManualStep): StepCell[] {
  const index = STEPS.findIndex((step) => step.id === current);
  return STEPS.map((step, position) => ({ label: step.label, state: position < index ? 'done' : position === index ? 'current' : 'todo' }));
}

export function mountManualPath(host: SetupHost, root: HTMLElement, signal: AbortSignal): void {
  if (signal.aborted) return;
  root.classList.add('cxq-manual');
  const foot = host.canvas.foot;
  let strip: HTMLElement | null = null;
  let life: AbortController | null = null;

  const run: ManualRun = {
    host,
    signal,
    root,
    project: null,
    hosts: [],
    go(step) {
      if (signal.aborted) return;
      life?.abort();
      const current = new AbortController();
      life = current;
      const onLeave = (): void => current.abort();
      signal.addEventListener('abort', onLeave, { once: true });
      current.signal.addEventListener('abort', () => signal.removeEventListener('abort', onLeave), { once: true });
      strip?.remove();
      strip = stepStrip(cells(step));
      foot.append(strip);
      if (step === 'name') renderNameStep(run);
      else if (step === 'install') renderInstallStep(run, current.signal);
      else renderVerifyStep(run, current.signal);
    }
  };

  signal.addEventListener('abort', () => {
    life?.abort();
    strip?.remove();
    strip = null;
  }, { once: true });
  run.go('name');
}
