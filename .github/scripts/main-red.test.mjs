import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAIN_RED_TITLE,
  describeCommit,
  failureBody,
  findMainRedIssue,
  planMainRed,
} from './main-red-lib.mjs';

const open = { number: 7, state: 'open', title: MAIN_RED_TITLE };

test('a failed run opens the issue when none is open', () => {
  assert.deepEqual(
    planMainRed({ conclusion: 'failure', headSha: 'a', mainSha: 'a', openIssue: null }),
    { action: 'open' },
  );
});

test('a failed run comments on the open issue instead of opening another', () => {
  assert.deepEqual(
    planMainRed({ conclusion: 'failure', headSha: 'a', mainSha: 'b', openIssue: open }),
    { action: 'comment', issue: 7 },
  );
});

test('a green run on the tip of main closes the open issue', () => {
  assert.deepEqual(
    planMainRed({ conclusion: 'success', headSha: 'b', mainSha: 'b', openIssue: open }),
    { action: 'close', issue: 7 },
  );
});

test('a green run on an older commit leaves the issue open', () => {
  assert.deepEqual(
    planMainRed({ conclusion: 'success', headSha: 'a', mainSha: 'b', openIssue: open }),
    { action: 'none' },
  );
});

test('green with no open issue, and cancelled runs, do nothing', () => {
  assert.equal(
    planMainRed({ conclusion: 'success', headSha: 'a', mainSha: 'a', openIssue: null }).action,
    'none',
  );
  assert.equal(
    planMainRed({ conclusion: 'cancelled', headSha: 'a', mainSha: 'a', openIssue: null }).action,
    'none',
  );
});

test('findMainRedIssue skips pull requests, closed issues and other titles', () => {
  const issues = [
    { number: 1, state: 'open', title: 'other' },
    { number: 2, state: 'open', title: MAIN_RED_TITLE, pull_request: {} },
    { number: 3, state: 'closed', title: MAIN_RED_TITLE },
    open,
  ];
  assert.equal(findMainRedIssue(issues), open);
  assert.equal(findMainRedIssue(issues.slice(0, 3)), null);
});

test('the issue body links the run and names the merged PR', () => {
  const body = failureBody({ runUrl: 'https://run/1', sha: 'abcdef123', prNumber: 42 });
  assert.match(body, /https:\/\/run\/1/);
  assert.match(body, /PR #42/);
  assert.equal(describeCommit({ sha: 'abcdef123', prNumber: null }), 'commit abcdef1');
});
