// CLI for main-red.yml: node main-red.mjs <conclusion> <head_sha> <run_url>
// Opens, updates or closes the single "main is red" issue (see main-red-lib.mjs).
import { api, list } from './github.mjs';
import {
  MAIN_RED_LABELS,
  MAIN_RED_TITLE,
  failureBody,
  failureComment,
  findMainRedIssue,
  greenComment,
  planMainRed,
} from './main-red-lib.mjs';

const [conclusion, sha, runUrl] = process.argv.slice(2);
if (!conclusion || !sha || !runUrl) {
  throw new Error('usage: main-red.mjs <conclusion> <head_sha> <run_url>');
}

const issues = list('issues?state=open');
const openIssue = findMainRedIssue(issues);
const mainSha = api('commits/main').sha;
const plan = planMainRed({ conclusion, headSha: sha, mainSha, openIssue });
const prNumber = api(`commits/${sha}/pulls`)?.[0]?.number ?? null;
const ctx = { runUrl, sha, prNumber };

if (plan.action === 'open') {
  const issue = api('issues', {
    method: 'POST',
    body: { title: MAIN_RED_TITLE, body: failureBody(ctx), labels: MAIN_RED_LABELS },
  });
  console.log(`opened #${issue.number}`);
} else if (plan.action === 'comment') {
  api(`issues/${plan.issue}/comments`, {
    method: 'POST',
    body: { body: failureComment(ctx) },
  });
  console.log(`commented on #${plan.issue}`);
} else if (plan.action === 'close') {
  api(`issues/${plan.issue}/comments`, { method: 'POST', body: { body: greenComment(ctx) } });
  api(`issues/${plan.issue}`, {
    method: 'PATCH',
    body: { state: 'closed', state_reason: 'completed' },
  });
  console.log(`closed #${plan.issue}`);
} else {
  console.log(`nothing to do (${conclusion})`);
}
