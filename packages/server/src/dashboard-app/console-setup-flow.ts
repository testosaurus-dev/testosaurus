import type { Canvas } from './console-canvas';
import type { ConsoleScreenContext } from './console-screen';
import type { Project } from './projects-api';

export const SETUP_LATER_KEY = 'testosaurus.setupLater';

export type SetupPath = 'agent' | 'manual';

export interface FirstReportFacts {
  submissionId: string;
  issueId: string | null;
  title: string | null;
  severity: string | null;
  category: string | null;
}

export interface SetupHost {
  readonly ctx: ConsoleScreenContext;
  readonly canvas: Canvas;
  readonly startedAt: number;
  appCreated(project: Project): void;
  firstReport(facts: FirstReportFacts): void;
  choosePath(path: SetupPath | null): void;
  finishLater(): void;
}

export function deferSetup(): void {
  try {
    sessionStorage.setItem(SETUP_LATER_KEY, '1');
  } catch {
    return;
  }
}

export function setupDeferred(): boolean {
  try {
    return sessionStorage.getItem(SETUP_LATER_KEY) === '1';
  } catch {
    return false;
  }
}
