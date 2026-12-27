// The loader of /admin: the inbox and the counters are read together, and neither failure
// closes the screen (#517).
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => ({ api: vi.fn(), identity: vi.fn() }));
vi.mock('../../data/api.ts', () => ({ api: calls.api }));
vi.mock('../../data/rpc.ts', async (original) => ({
  ...(await original<object>()),
  identity: calls.identity,
}));

import { loader } from '../home-page.tsx';

const INBOX = { types: ['access'], items: [] };
const answers = (byPath: Record<string, unknown>) => {
  calls.api.mockImplementation(({ path }: { path: string }) =>
    path in byPath ? Promise.resolve(byPath[path]) : Promise.reject(new Error('down')),
  );
};

describe('admin home loader', () => {
  beforeEach(() => {
    calls.identity.mockResolvedValue({});
  });

  it('answers the counters and the inbox', async () => {
    answers({ 'overview/admin': { users_pending: 2 }, 'admin-queues/inbox': INBOX });
    expect(await loader()).toEqual({ counts: { users_pending: 2 }, inbox: INBOX });
  });

  it('marks an inbox it could not read as null, not as empty', async () => {
    answers({ 'overview/admin': { users_pending: 2 } });
    expect(await loader()).toEqual({ counts: { users_pending: 2 }, inbox: null });
  });
});
