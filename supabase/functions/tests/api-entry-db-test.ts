// With both settings, the function starts the app; no token means no database call.
import assert from 'node:assert/strict';
import { it } from 'node:test';

import { requests, served } from './deno-stub.ts';

it('starts the app and refuses a request without a token', async () => {
  const deno = (globalThis as { Deno?: { env: { get: (name: string) => string | undefined } } })
    .Deno;
  assert.ok(deno);
  const get = deno.env.get;
  deno.env.get = (name) =>
    name === 'SUPABASE_DB_URL' ? 'postgres://u:p@db.test:6543/x' : get(name);
  await import('../api/index.ts');
  const handler = served[0];
  assert.ok(handler);
  const response = await handler(new Request('https://fn.test/api/me'));
  assert.equal(response.status, 401);
  assert.deepEqual(requests, []);
});
