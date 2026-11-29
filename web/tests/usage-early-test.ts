// Its own file, so the tracker has not started yet in this process: the 404 opened from a link
// reports its action before the tracker chunk loads (review finding on #274).
import assert from 'node:assert/strict';
import { it } from 'node:test';

import { UsageSession, type UsageRouter } from '../src/data/usage.ts';
import type { UsageEvent } from '../src/lib/usage-model.ts';
import { reportAction, takeEarlyActions } from '../src/lib/usage-signal.ts';

function session(win: Window, sent: UsageEvent[]): UsageSession {
  const router: UsageRouter = {
    state: { matches: [{ route: { path: '/' } }, { route: { path: '*' } }] },
    subscribe: () => () => undefined,
  };
  return new UsageSession({ win, router, send: (e) => sent.push(e), flush: () => undefined });
}

it('counts an action reported before the tracker started, once', () => {
  const document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const win = Object.assign(new EventTarget(), {
    document,
    performance: { now: () => 0 },
    crypto: { randomUUID: () => 'visit-1' },
    matchMedia: () => ({ matches: false }),
  }) as unknown as Window;
  reportAction('not_found');
  const sent: UsageEvent[] = [];
  session(win, sent).start();
  assert.deepEqual(
    sent.map((e) => [e.kind, e.screen, e.action ?? null]),
    [
      ['visit_start', 'not-found', null],
      ['action', 'not-found', 'not_found'],
    ],
  );
  assert.deepEqual(takeEarlyActions(), []);
  for (let i = 0; i < 20; i += 1) reportAction('later');
  assert.deepEqual(takeEarlyActions(), []);
});
