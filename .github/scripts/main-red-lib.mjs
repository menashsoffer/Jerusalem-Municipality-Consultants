// Pure decisions for main-red.yml: one open "main is red" issue while CI on
// main fails, closed again once main is green. I/O lives in main-red.mjs.

export const MAIN_RED_TITLE = 'main אדום: CI נכשל על main';
export const MAIN_RED_LABELS = ['bug', 'עדיפות: גבוהה', 'תחום: תשתית'];

/** The open main-red issue among `issues` (pull requests excluded), or null. */
export function findMainRedIssue(issues) {
  return (
    issues.find(
      (i) => !i.pull_request && i.state === 'open' && i.title === MAIN_RED_TITLE,
    ) ?? null
  );
}

/** One line naming the commit and the PR that brought it to main. */
export function describeCommit({ sha, prNumber }) {
  const short = sha.slice(0, 7);
  return prNumber ? `commit ${short} (PR #${prNumber})` : `commit ${short}`;
}

export function failureBody({ runUrl, sha, prNumber }) {
  return [
    `ה-CI נכשל על main אחרי ${describeCommit({ sha, prNumber })}.`,
    '',
    `ריצה: ${runUrl}`,
    '',
    'מתקנים את זה לפני כל עבודה אחרת: כל PR שנפתח מעכשיו נבנה על main שבור.',
    'ה-issue נסגר לבד כשה-CI על main חוזר לירוק.',
  ].join('\n');
}

export function failureComment({ runUrl, sha, prNumber }) {
  return `עדיין אדום אחרי ${describeCommit({ sha, prNumber })}. ריצה: ${runUrl}`;
}

export function greenComment({ runUrl, sha, prNumber }) {
  return `main חזר לירוק אחרי ${describeCommit({ sha, prNumber })}. ריצה: ${runUrl}`;
}

/**
 * What to do after a CI run on main completes.
 * - failure: open the issue, or comment on the open one.
 * - success on main's current tip: close the open issue. A green run on an
 *   older commit says nothing about main now, so it is ignored.
 * - anything else (cancelled, skipped): nothing.
 */
export function planMainRed({ conclusion, headSha, mainSha, openIssue }) {
  if (conclusion === 'failure') {
    return openIssue
      ? { action: 'comment', issue: openIssue.number }
      : { action: 'open' };
  }
  if (conclusion === 'success' && openIssue && headSha === mainSha) {
    return { action: 'close', issue: openIssue.number };
  }
  return { action: 'none' };
}
