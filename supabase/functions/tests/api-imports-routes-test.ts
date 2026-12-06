import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { USERS } from '../../tests/access-fixture.ts';
import { harness, type Harness } from './api-support.ts';

// What the Excel import routes check before and around the SQL: a token, the outer shape of
// the body, and how a refusal from the service or the database is answered.

const MISSING = '40000000-0000-0000-0000-0000000000ef';
const PATHS = ['/excel/stage', '/excel/decide', '/excel/apply'];
const BAD: [string, unknown][] = [
  ['/excel/stage', {}],
  ['/excel/stage', { batch: [] }],
  ['/excel/stage', { batch: {}, extra: 1 }],
  ['/excel/decide', { decisions: {} }],
  ['/excel/apply', { batch: 'nope' }],
];

describe('Excel import routes', () => {
  let h: Harness;
  const post = (path: string, token: string | undefined, body: unknown) =>
    h.request(`/imports${path}`, token, { method: 'POST', body: JSON.stringify(body) });
  const message = async (response: Response) =>
    ((await response.json()) as { message: string }).message;
  before(async () => {
    h = await harness();
  });
  after(async () => {
    await h.close();
  });

  it('refuses a request without a token', async () => {
    for (const path of PATHS) assert.equal((await post(path, undefined, {})).status, 401, path);
  });

  it('answers 400 for a body of the wrong shape', async () => {
    const token = await h.token(USERS.admin);
    for (const [path, body] of BAD) {
      assert.equal((await post(path, token, body)).status, 400, `${path} ${JSON.stringify(body)}`);
    }
  });

  it('answers 403 to anyone but an admin', async () => {
    const viewer = await h.token(USERS.viewer);
    assert.equal((await post('/excel/stage', viewer, { batch: {} })).status, 403);
    assert.equal((await post('/excel/decide', viewer, { decisions: [] })).status, 403);
    assert.equal((await post('/excel/apply', viewer, { batch: MISSING })).status, 403);
  });

  it('answers 404 for a batch that does not exist', async () => {
    const admin = await h.token(USERS.admin);
    assert.equal((await post('/excel/apply', admin, { batch: MISSING })).status, 404);
  });

  it('answers 400 with a reason for a registry id that matches no registry', async () => {
    const hash = 'e'.repeat(64);
    await h.pg.query(
      `insert into storage.objects (bucket_id, name, metadata)
      values ('source-files', $1, '{"size": 500}')`,
      [`excel/${hash}.xlsx`],
    );
    const batch = {
      file_name: 'source.xlsx',
      storage_path: `excel/${hash}.xlsx`,
      content_sha256: hash,
      registry_id: MISSING,
      rows: [{ row_number: 2, raw: { name: 'ספק' }, edited: { name: 'ספק' } }],
    };
    const response = await post('/excel/stage', await h.token(USERS.admin), { batch });
    assert.equal(response.status, 400);
    assert.equal(await message(response), 'reason:import_registry_invalid');
  });
});
