import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { GuideProcess } from '../api/guide.ts';
import { leftText, screensAhead, screensPassed } from '../model/progress.ts';
import { buildWalk } from '../model/walk.ts';
import { PAYMENT, step } from './fixture.ts';

const move = (from: number, to: number) => ({ from, to, verification: 'extracted' }) as const;

describe('progress of a guide walk (#540)', () => {
  it('counts screens, and the closing shape is the finish, not a step', () => {
    const walk = buildWalk(PAYMENT);
    assert.deepEqual(screensAhead(walk, [1]), { least: 2, most: 2 });
    assert.deepEqual(screensAhead(walk, [1, 2, 3]), { least: 0, most: 0 });
    assert.equal(screensPassed(walk, [1]), 1);
    assert.equal(screensPassed(walk, [1, 2, 3]), 3);
  });

  it('fills one part for a picked option that is not repeated, and knows a shorter way', () => {
    // 1 forks to 2 (then 4, 5) and to 3, the end of its way. 2 says nothing beyond its card.
    const process: GuideProcess = {
      ...PAYMENT,
      steps: [1, 2, 3, 4, 5].map((id) => step(id, [id, id])),
      transitions: [move(1, 2), move(1, 3), move(2, 4), move(4, 5)],
      links: [],
    };
    const walk = buildWalk(process);
    assert.deepEqual(screensAhead(walk, [1]), { least: 1, most: 2 });
    assert.equal(screensPassed(walk, [1, 2, 4]), 2);
    assert.deepEqual(screensAhead(walk, [1, 2, 4]), { least: 1, most: 1 });
    assert.equal(screensPassed(walk, [1, 9, 9]), 1);
  });

  it('says how many steps are left in plain words', () => {
    assert.equal(leftText({ least: 0, most: 0 }), 'שלב אחרון');
    assert.equal(leftText({ least: 1, most: 1 }), 'נשאר עוד שלב אחד');
    assert.equal(leftText({ least: 0, most: 1 }), 'נשאר עד שלב אחד');
    assert.equal(leftText({ least: 4, most: 4 }), 'נשארו עוד 4 שלבים');
    assert.equal(leftText({ least: 2, most: 4 }), 'נשארו עד 4 שלבים');
  });
});
