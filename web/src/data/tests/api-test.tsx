// How api() sends a call: GET for the queue reads, POST with a JSON body for the rest.
import { afterEach, describe, expect, it, vi } from 'vitest';

import { z } from 'zod';

import { api } from '../api.ts';
import { DataError } from '../client.ts';
import type * as RpcModule from '../rpc.ts';

vi.mock('../rpc.ts', async (original) => ({
  ...(await original<typeof RpcModule>()),
  authorized: <T,>(request: (token: string) => Promise<T>) => request('token'),
}));

afterEach(() => {
  vi.restoreAllMocks();
});

const init = (fetcher: ReturnType<typeof vi.fn>) =>
  (fetcher.mock.calls[0] as [string, RequestInit])[1];

describe('api', () => {
  it('reads a queue with GET and no body', async () => {
    const fetcher = vi.fn(() => Promise.resolve(Response.json([])));
    const rows = await api(
      { path: 'supplier-accounts/link-queue', body: null },
      z.array(z.unknown()),
      { fetcher },
    );
    expect(rows).toEqual([]);
    expect(String((fetcher.mock.calls[0] as unknown[])[0])).toMatch(
      /\/functions\/v1\/api\/supplier-accounts\/link-queue$/u,
    );
    expect(init(fetcher).method).toBe('GET');
    expect(init(fetcher).body).toBeUndefined();
  });

  it('sends a decision as a POST with a JSON body', async () => {
    const fetcher = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
    const body = { account: 'a1', approve: true };
    await api({ path: 'supplier-accounts/decide', body }, z.null(), { fetcher });
    expect(init(fetcher).method).toBe('POST');
    expect(init(fetcher).body).toBe(JSON.stringify(body));
  });

  it('sends a failed queue read once more, but never a write', async () => {
    const failing = () => vi.fn(() => Promise.resolve(new Response('', { status: 503 })));
    const pause = vi.fn(() => Promise.resolve());
    const read = failing();
    await expect(
      api({ path: 'supplier-accounts/documents/queue', body: null }, z.unknown(), {
        fetcher: read,
        pause,
      }),
    ).rejects.toBeInstanceOf(DataError);
    expect(read).toHaveBeenCalledTimes(2);
    const write = failing();
    await expect(
      api({ path: 'supplier-accounts/revoke', body: {} }, z.unknown(), { fetcher: write, pause }),
    ).rejects.toBeInstanceOf(DataError);
    expect(write).toHaveBeenCalledTimes(1);
  });
});
