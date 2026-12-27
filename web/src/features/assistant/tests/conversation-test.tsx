// What the next question carries: the last logged turns, and nothing from a failed one.
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import type { ask, Reply } from '../api/ask.ts';
import { MAX_PREVIOUS, useConversation } from '../conversation.tsx';

function conversation(replies: Reply[]) {
  const asker = vi.fn<typeof ask>(() =>
    Promise.resolve(replies.shift() ?? { ok: false, text: 'x' }),
  );
  const { result } = renderHook(() => useConversation(asker));
  const send = (question: string) => act(() => result.current.send(question));
  return { asker, send };
}

const answered = (turn: string): Reply => ({ ok: true, text: 'תשובה', turn });

it('continues the turns that were answered, and skips a failure', async () => {
  const { asker, send } = conversation([answered('t1'), { ok: false, text: 'תקלה' }]);
  await send('ראשונה');
  await send('נכשלה');
  await send('המשך');
  expect(asker.mock.calls.map(([, previous]) => previous)).toEqual([[], ['t1'], ['t1']]);
});

it('keeps only as many turns as the function accepts', async () => {
  const ids = Array.from({ length: MAX_PREVIOUS + 2 }, (_, i) => `t${String(i)}`);
  const { asker, send } = conversation(ids.map(answered));
  for (const id of ids) await send(id);
  await send('אחרונה');
  expect(asker.mock.lastCall?.[1]).toEqual(ids.slice(-MAX_PREVIOUS));
});
