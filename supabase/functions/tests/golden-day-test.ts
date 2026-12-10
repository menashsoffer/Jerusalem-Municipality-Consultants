import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it } from 'node:test';

import { israelDay, replayDay } from './golden-support.ts';

replayDay('api-usage');

// #492: a replayed test must see the recorded day both in Israel (the routes' "today") and in
// UTC (the database's current_date), at any hour the test runs, midnight to 02:00 included.

it('replays on the recorded day in Israel and in UTC alike', () => {
  const file = new URL('./golden/api-usage.json', import.meta.url);
  const day = (JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>)['(recorded on)'];
  assert.equal(israelDay(), day);
  assert.equal(new Date().toISOString().slice(0, 10), day);
});
