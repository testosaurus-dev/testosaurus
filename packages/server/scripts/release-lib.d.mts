export interface ReleaseCommit {
  subject: string;
  body?: string;
}

export function inferBump(commits: ReleaseCommit[]): 'major' | 'minor' | 'patch';
export function parseChangelogCommits(lines: string[]): { text: string }[];

export interface ReleaseGateStep {
  name: string;
  command: string[];
}

export function releaseGateSteps(): ReleaseGateStep[];
export function deploySteps(): ReleaseGateStep[];
export function deployArgsViolation(args: string[]): string | null;
export function sdkRegistryLag(published: string, local: string): boolean;
