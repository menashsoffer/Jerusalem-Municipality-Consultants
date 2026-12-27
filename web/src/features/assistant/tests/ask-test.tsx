// The assistant's data layer: every answer and every failure becomes one line of Hebrew.
import { describe, expect, it, vi } from 'vitest';

import * as rpc from '../../../data/rpc.ts';
import type * as RpcModule from '../../../data/rpc.ts';
import { ask, MAX_QUESTION_LENGTH, NO_ANSWER, NOT_YET } from '../api/ask.ts';

vi.mock('../../../data/rpc.ts', async (original) => ({
  ...(await original<typeof RpcModule>()),
  freshToken: vi.fn(() => Promise.resolve('caller-token')),
  recoverSession: vi.fn(() => Promise.resolve(null)),
}));

function answering(status: number, body: unknown): typeof fetch {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return vi.fn(() => Promise.resolve(new Response(text, { status })));
}

describe('asking מנש', () => {
  it('sends the question with the caller token and returns the answer', async () => {
    const fetcher = answering(200, { answer: 'תשובה' });
    await expect(ask('  מה זה?  ', [], fetcher)).resolves.toEqual({ ok: true, text: 'תשובה' });
    const [url, init] = vi.mocked(fetcher).mock.calls[0] ?? [];
    expect(url).toMatch(/\/functions\/v1\/assistant$/u);
    const headers = (init?.headers ?? {}) as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer caller-token');
    expect(JSON.parse(init?.body as string)).toEqual({ question: 'מה זה?' });
  });

  it('sends the ids of the turns the question continues and reads the new one', async () => {
    const fetcher = answering(200, { answer: 'תשובה', turn: 't3' });
    const reply = await ask('ומה לגבי 500?', ['t1', 't2'], fetcher);
    expect(reply).toEqual({ ok: true, text: 'תשובה', turn: 't3' });
    const init = vi.mocked(fetcher).mock.calls[0]?.[1];
    expect(JSON.parse(init?.body as string)).toEqual({
      question: 'ומה לגבי 500?',
      previous: ['t1', 't2'],
    });
  });

  it('never sends more than the function accepts', async () => {
    const fetcher = answering(200, { answer: 'x' });
    await ask('א'.repeat(MAX_QUESTION_LENGTH + 50), [], fetcher);
    const init = vi.mocked(fetcher).mock.calls[0]?.[1];
    const sent = JSON.parse(init?.body as string) as { question: string };
    expect(sent.question).toHaveLength(MAX_QUESTION_LENGTH);
  });

  it.each([
    [429, 'הגעת למכסת השאלות היומית, אפשר לנסות שוב מחר'],
    [403, 'העוזר זמין כרגע למנהלי מערכת בלבד'],
    [502, 'אירעה תקלה במערכת, נסו שוב מאוחר יותר'],
  ])('shows the function message for %i', async (status, error) => {
    await expect(ask('ש', [], answering(status, { error }))).resolves.toEqual({
      ok: false,
      text: error,
    });
  });

  it('renews the session on 401 and shows the sign-in message', async () => {
    const reply = await ask('ש', [], answering(401, { error: 'נדרשת התחברות' }));
    expect(reply).toEqual({ ok: false, text: 'נדרשת התחברות' });
    expect(rpc.recoverSession).toHaveBeenCalledWith('caller-token');
  });

  it('says "not yet" before the function is deployed or when the network fails', async () => {
    await expect(ask('ש', [], answering(404, 'Not Found'))).resolves.toEqual({
      ok: false,
      text: NOT_YET,
    });
    const offline = vi.fn(() => Promise.reject(new TypeError('offline')));
    await expect(ask('ש', [], offline as unknown as typeof fetch)).resolves.toEqual({
      ok: false,
      text: NOT_YET,
    });
  });

  it('falls back to a general line for an empty or broken body', async () => {
    await expect(ask('ש', [], answering(500, 'oops'))).resolves.toEqual({
      ok: false,
      text: NO_ANSWER,
    });
    await expect(ask('ש', [], answering(200, 'oops'))).resolves.toEqual({
      ok: false,
      text: NO_ANSWER,
    });
    await expect(ask('ש', [], answering(200, { answer: '' }))).resolves.toEqual({
      ok: false,
      text: NO_ANSWER,
    });
  });
});
