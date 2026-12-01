// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFakes, installFakes, listBody, mountInbox, resetFakes } from './console-inbox-test-kit';
import type { Fakes, InboxMount } from './console-inbox-test-kit';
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

function emptyRoute({ url }: { url: URL }): { status: number; data: unknown } | undefined {
  if (url.pathname !== '/api/issues') return undefined;
  const params = url.searchParams;
  if (params.get('perPage') === '1') return { status: 200, data: listBody([], { total: 0, reportTotal: 0 }) };
  return undefined;
}

const states = (mounted: InboxMount): Array<string | undefined> =>
  Array.from(mounted.test.root.querySelectorAll<HTMLElement>('.cxi-empty .cxk-milestone')).map((node) => node.dataset.state);

describe('the new app strip', () => {
  it('shows the agent cell as unknown while the agent state is unknown and fills it in when the status arrives', async () => {
    current = await mountInbox(fakes, { items: [], route: emptyRoute, snapshot: { agent: null } });
    expect(states(current)).toEqual(['todo', 'todo', 'unknown']);
    current.test.setSnapshot({ ready: true, agent: { kind: 'none' } });
    await settle();
    expect(states(current)).toEqual(['todo', 'todo', 'todo']);
    current.test.setSnapshot({ agent: { kind: 'active', agent: 'claude code', ago: '1 min' } });
    await settle();
    expect(states(current)).toEqual(['todo', 'todo', 'done']);
  });

  it('puts the strip in when the agent goes from connected to not started after the load', async () => {
    current = await mountInbox(fakes, { items: [], route: emptyRoute, snapshot: { ready: true, agent: { kind: 'active', agent: 'claude code', ago: '1 min' } } });
    current.test.setSnapshot({ agent: { kind: 'none' } });
    await settle();
    expect(states(current)).toEqual(['todo', 'todo', 'todo']);
  });
});
