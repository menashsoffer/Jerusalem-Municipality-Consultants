import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { GuideProcess } from '../api/guide.ts';
import { asksAmount, coverOf, optionScene, sceneOf } from '../model/scenes.ts';
import {
  buildWalk,
  isEnd,
  optionsAfter,
  pathBefore,
  pathTo,
  picksOf,
  readPath,
  startPath,
} from '../model/walk.ts';
import { PAYMENT, step } from './fixture.ts';

const walk = buildWalk(PAYMENT);
const ids = (path: number[]) => optionsAfter(walk, path).map((option) => option.to);
function pick(path: number[], to: number) {
  const option = optionsAfter(walk, path).find((o) => o.to === to);
  assert.ok(option);
  return option;
}
const extracted = (from: number, to: number | null) =>
  ({ from, to, verification: 'extracted' }) as const;

describe('guide walk', () => {
  it('opens on the only start and offers the options of a fork from the right', () => {
    assert.deepEqual(startPath(walk), [1]);
    assert.deepEqual(ids([1]), [2]);
    assert.deepEqual(ids([1, 2]), [3, 4]);
    assert.deepEqual(ids([1, 2, 3, 5]), []);
  });

  it('marks a move that was not verified', () => {
    assert.equal(optionsAfter(walk, [1, 2, 4])[0]?.verified, false);
    assert.equal(optionsAfter(walk, [1, 2, 3])[0]?.verified, true);
  });

  it('shows a picked option as a screen when it has more to say or its way on is unsure', () => {
    assert.deepEqual(pathTo(walk, [1, 2], pick([1, 2], 3)), [1, 2, 3]);
    assert.deepEqual(pathTo(walk, [1, 2], pick([1, 2], 4)), [1, 2, 4]);
  });

  it('skips the screen of a picked option that only repeats its card', () => {
    const transitions = PAYMENT.transitions.map((t) =>
      t.from === 4 && t.to === 5 ? extracted(4, 5) : t,
    );
    const plain = buildWalk({ ...PAYMENT, transitions });
    const option = optionsAfter(plain, [1, 2]).find((o) => o.to === 4);
    assert.ok(option);
    assert.deepEqual(pathTo(plain, [1, 2], option), [1, 2, 4, 5]);
    assert.deepEqual(pathBefore(plain, [1, 2, 4, 5]), [1, 2]);
    const linked = buildWalk({
      ...PAYMENT,
      transitions,
      links: [{ step_id: 4, kind: 'document', url: 'https://sp.test/b', process_id: null }],
    });
    assert.deepEqual(pathTo(linked, [1, 2], option), [1, 2, 4]);
  });

  it('goes back one screen at a time, to the opening choice too', () => {
    assert.deepEqual(pathBefore(walk, [1, 2, 3, 5]), [1, 2, 3]);
    assert.deepEqual(pathBefore(walk, [1, 2, 4, 5]), [1, 2, 4]);
    assert.deepEqual(pathBefore(walk, [1, 2]), [1]);
    assert.deepEqual(pathBefore(walk, [1]), []);
  });

  it('reads a path from the address and stops at what the chart does not allow', () => {
    assert.deepEqual(readPath(walk, '1.2.4'), [1, 2, 4]);
    assert.deepEqual(readPath(walk, '1.2.5'), [1, 2]);
    assert.deepEqual(readPath(walk, '7.x'), [1]);
    assert.deepEqual(readPath(walk, null), [1]);
  });

  it('remembers the picks at forks only, without the closing shape', () => {
    assert.deepEqual(
      picksOf(walk, [1, 2, 3, 5]).map((s) => s.id),
      [3],
    );
    assert.equal(isEnd(walk, [1, 2, 3, 5]), true);
    assert.equal(isEnd(walk, [1, 2, 3]), false);
  });

  it('asks where to start when there are several starts, and never walks in a circle', () => {
    const process: GuideProcess = {
      ...PAYMENT,
      steps: [step(1, [1, 5]), step(2, [1, 2]), step(3, [3, 3]), step(4, [4, 3])],
      transitions: [extracted(1, 3), extracted(2, 3), extracted(3, 4), extracted(4, 3)],
    };
    const several = buildWalk(process);
    assert.deepEqual(startPath(several), []);
    assert.deepEqual(
      optionsAfter(several, []).map((o) => o.to),
      [2, 1],
    );
    assert.deepEqual(optionsAfter(several, [1, 3, 4]), []);
  });

  it('takes a remark out of the choices and keeps it beside its step (#540)', () => {
    const remark = { body: 'במידה ומדובר בספק יחיד, יש לפנות לוועדה' };
    const process: GuideProcess = {
      ...PAYMENT,
      steps: [step(1, [1, 1]), step(2, [2, 1]), step(3, [2, 5], remark), step(4, [3, 1], remark)],
      transitions: [extracted(1, 2), extracted(1, 3), extracted(2, 4)],
    };
    const noted = buildWalk(process);
    assert.deepEqual(
      optionsAfter(noted, [1]).map((o) => o.to),
      [2],
    );
    assert.deepEqual(
      noted.asides.get(1)?.map((s) => s.id),
      [3],
    );
    // The only way on stays a step, whatever its words are.
    assert.deepEqual(
      optionsAfter(noted, [1, 2]).map((o) => o.to),
      [4],
    );
    assert.deepEqual(noted.loose, []);
  });

  it('leads an arrow whose end was lost to the start right below it, not verified', () => {
    const process: GuideProcess = {
      ...PAYMENT,
      steps: [step(1, [1, 1]), step(2, [3, 1]), step(3, [6, 1]), step(4, [8, 1]), step(9, [2, 9])],
      transitions: [extracted(1, 2), extracted(2, null), extracted(3, 4)],
    };
    const joined = buildWalk(process);
    assert.deepEqual(joined.next.get(2), [{ to: 3, verified: false }]);
    assert.deepEqual(startPath(joined), [1]);
    assert.deepEqual(
      joined.loose.map((s) => s.id),
      [9],
    );
  });
});

describe('guide scenes', () => {
  const options = [step(1, [1, 1], { body: 'עד 5,000 ש"ח' }), step(2, [1, 2], { body: '20000+' })];

  it('asks for the amount only when every option names a sum', () => {
    assert.equal(asksAmount(options), true);
    assert.equal(asksAmount([...options, step(3, [1, 3])]), false);
    assert.equal(asksAmount(options.slice(0, 1)), false);
  });

  it('picks a picture by the kind of step, then by its words', () => {
    assert.equal(sceneOf(step(1, [1, 1], { kind: 'end' })), 'finish');
    assert.equal(sceneOf(step(1, [1, 1], { kind: 'signatures' })), 'sign');
    assert.equal(sceneOf(step(1, [1, 1], { body: 'אישור ועדת מכרזים' })), 'tender');
    assert.equal(sceneOf(step(1, [1, 1], { body: 'אספקת הטובין' })), 'catalog');
    assert.equal(sceneOf(step(1, [1, 1]), options), 'money');
    assert.equal(sceneOf(step(1, [1, 1]), [step(2, [2, 1]), step(3, [2, 2])]), 'choose');
    assert.equal(sceneOf(step(1, [1, 1], { kind: 'reference' })), 'book');
    assert.equal(sceneOf(step(1, [1, 1])), 'form');
  });

  it('grows the pile of coins from one amount to the next', () => {
    assert.equal(optionScene(options, 0), 'tier-1');
    assert.equal(optionScene(options, 1), 'tier-2');
    assert.equal(optionScene(options, 7), 'form');
    assert.equal(coverOf('תשלום'), 'pay');
    assert.equal(coverOf('תהליך חדש'), 'contract');
  });
});
