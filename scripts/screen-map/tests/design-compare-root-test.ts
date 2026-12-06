import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { mockupSnapshot, type MockupPage } from '../design-compare-root.ts';

function page(mains: number): MockupPage {
  return {
    getByRole: () => ({
      count: () => Promise.resolve(mains),
      first: () => ({ ariaSnapshot: () => Promise.resolve('- main') }),
    }),
    locator: () => ({ ariaSnapshot: () => Promise.resolve('- body') }),
  };
}

describe('mockupSnapshot', () => {
  it('snapshots main, like the screen checks, so a header outside it is not compared', async () => {
    assert.equal(await mockupSnapshot(page(1)), '- main');
  });

  it('falls back to the whole body when the mockup has no main', async () => {
    assert.equal(await mockupSnapshot(page(0)), '- body');
  });
});
