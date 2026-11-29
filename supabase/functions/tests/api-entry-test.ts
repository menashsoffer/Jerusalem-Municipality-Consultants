// The api function's start-up under the Edge Runtime settings (see deno-stub.ts).
import assert from 'node:assert/strict';
import { it } from 'node:test';

import { served } from './deno-stub.ts';

it('answers 503 when the database URL is missing', async () => {
  await import('../api/index.ts');
  assert.equal(served.length, 1);
  const handler = served[0];
  assert.ok(handler);
  const response = await handler(new Request('https://fn.test/api/me'));
  assert.equal(response.status, 503);
});
