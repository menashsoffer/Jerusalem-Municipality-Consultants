import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { USERS } from '../../tests/access-fixture.ts';
import { REGISTRIES_FIXTURE, UNKNOWN_VERSION, VERSION } from './api-registries-fixture.ts';
import { parity, recorded } from './api-parity-support.ts';
import { harness, type Harness } from './api-support.ts';
import { replayDay } from './golden-support.ts';

replayDay('api-registries');

// The registry routes for every role, against what the dropped registry_reviews,
// registry_review and set_registry_validity answered on the same version
// (api-parity-support.ts, recorded()).

const ROUND_TRIP = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown;
const VALIDITY = `select valid_until::text as valid_until from public.registry_versions
  where id = '${VERSION}'`;

describe('registry verification routes answer as the SQL functions did', () => {
  let h: Harness;
  let compare: ReturnType<typeof recorded>;
  before(async () => {
    h = await harness();
    await h.pg.exec(REGISTRIES_FIXTURE);
    compare = recorded('api-registries', parity(h, [VALIDITY], '/registries'));
  });
  after(async () => {
    await h.close();
  });

  it('lists the registries to review for every role the same way', async () => {
    for (const [role, user] of Object.entries(USERS)) {
      const before = await compare.old(user, 'select public.registry_reviews() as v', []);
      const after = await compare.route(user, '/reviews');
      assert.deepEqual(ROUND_TRIP(after.answer), ROUND_TRIP(before.answer), role);
    }
    for (const role of ['admin', 'manager'] as const) {
      const { answer } = await compare.route(USERS[role], '/reviews');
      assert.equal((answer as unknown[]).length, 1, role);
    }
    assert.equal((await compare.route(USERS.viewer, '/reviews')).answer, '42501');
  });

  it('reads one version for every role the same way', async () => {
    for (const version of [VERSION, UNKNOWN_VERSION]) {
      for (const [role, user] of Object.entries(USERS)) {
        const sql = 'select public.registry_review($1) as v';
        const before = await compare.old(user, sql, [version]);
        const after = await compare.route(user, '/review', { version });
        assert.deepEqual(ROUND_TRIP(after.answer), ROUND_TRIP(before.answer), `${role} ${version}`);
      }
    }
    const { answer } = await compare.route(USERS.manager, '/review', { version: VERSION });
    assert.equal((answer as { members: unknown[] }).members.length, 1);
    assert.equal(
      (await compare.route(USERS.admin, '/review', { version: UNKNOWN_VERSION })).answer,
      '42501',
    );
  });

  it('sets the validity for every role the same way', async () => {
    const dates = ['2026-12-31', '2026-01-01', '2025-12-31', null];
    for (const valid_until of dates) {
      for (const [role, user] of Object.entries(USERS)) {
        const sql = "select 'ok' as v from (select public.set_registry_validity($1, $2)) s";
        const before = await compare.old(user, sql, [VERSION, valid_until]);
        const after = await compare.route(user, '/validity', { version: VERSION, valid_until });
        assert.deepEqual(after, before, `${role} ${String(valid_until)}`);
      }
    }
  });

  it('answers 403, 400 and 204 and leaves the date as asked', async () => {
    const body = { version: VERSION, valid_until: '2026-06-30' };
    assert.equal((await compare.route(USERS.editor, '/validity', body)).answer, '42501');
    assert.equal(
      (await compare.route(USERS.admin, '/validity', { ...body, valid_until: '2025-01-01' }))
        .answer,
      '22023',
    );
    assert.equal((await compare.route(USERS.manager, '/validity', body)).answer, 'ok');
    const { rows } = await h.pg.query<{ valid_until: string }>(VALIDITY);
    assert.equal(rows[0]?.valid_until, '2026-06-30');
    assert.equal(
      (await compare.route(USERS.admin, '/validity', { ...body, valid_until: null })).answer,
      'ok',
    );
    assert.equal(
      (
        await compare.route(USERS.admin, '/validity', {
          version: UNKNOWN_VERSION,
          valid_until: null,
        })
      ).answer,
      '42501',
    );
  });

  it('answers 401 without a valid token and 400 for a bad body', async () => {
    assert.equal((await h.request('/registries/reviews', 'bad')).status, 401);
    const token = await h.token(USERS.admin);
    const post = (path: string, body: unknown) =>
      h.request(`/registries${path}`, token, { method: 'POST', body: JSON.stringify(body) });
    assert.equal((await post('/review', { version: 'nope' })).status, 400);
    assert.equal(
      (await post('/validity', { version: VERSION, valid_until: '31/12/2026' })).status,
      400,
    );
    assert.equal(
      (await post('/validity', { version: VERSION, valid_until: null, x: 1 })).status,
      400,
    );
    const noToken = await h.request('/registries/validity', 'bad', { method: 'POST', body: '{}' });
    assert.equal(noToken.status, 401);
  });
});
