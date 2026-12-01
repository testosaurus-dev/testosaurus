// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFakes, installFakes, item, mountInbox, resetFakes } from './console-inbox-test-kit';
import type { Fakes, InboxMount } from './console-inbox-test-kit';
import type { IssueChangeKind } from './console-issue-detail';
import { settle, shutdown } from './console-test-kit';

let fakes: Fakes;
let current: InboxMount | null = null;

beforeEach(() => {
  fakes = createFakes();
  installFakes(fakes);
});

afterEach(async () => {
  await current?.test.destroy();
  current = null;
  await shutdown();
  resetFakes();
});

async function mountCounting(): Promise<{ mounted: InboxMount; refreshes: () => number }> {
  current = await mountInbox(fakes, { items: [item('r1'), item('r2')] });
  let refreshed = 0;
  current.test.ctx.status.refresh = async () => {
    refreshed += 1;
  };
  return { mounted: current, refreshes: () => refreshed };
}

describe('the open count in the top bar after a change from the issue view', () => {
  it.each<IssueChangeKind>(['status', 'raised', 'deleted', 'grouping'])('asks for a fresh status after a %s change', async (kind) => {
    const { refreshes } = await mountCounting();
    fakes.host!.onChanged({ submissionId: 'r1', issueId: 'i-r1', kind });
    await settle();
    expect(refreshes()).toBe(1);
  });

  it.each<IssueChangeKind>(['fix', 'analysis', 'notes'])('leaves the status alone after a %s change', async (kind) => {
    const { refreshes } = await mountCounting();
    fakes.host!.onChanged({ submissionId: 'r1', issueId: 'i-r1', kind });
    await settle();
    expect(refreshes()).toBe(0);
  });
});
