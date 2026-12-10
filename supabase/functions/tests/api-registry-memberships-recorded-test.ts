import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { SUPPLIER, UNIT_2, USERS } from '../../tests/access-fixture.ts';
import { REGISTRIES_FIXTURE, VERSION } from './api-registries-fixture.ts';
import { parity, recorded } from './api-parity-support.ts';
import { harness, type Harness } from './api-support.ts';
import { replayDay } from './golden-support.ts';

replayDay('api-registry-memberships');

// registries/memberships/decide for every role, against what decide_membership answered on the
// same membership (recorded()).

const MINE = '61000000-0000-0000-0000-000000000001';
const REMOVED = '61000000-0000-0000-0000-000000000002';
const OTHER = '61000000-0000-0000-0000-000000000003';
const MISSING = '61000000-0000-0000-0000-0000000000ff';
const OTHER_REGISTRY = '31000000-0000-0000-0000-000000000001';
const OTHER_VERSION = '31000000-0000-0000-0000-000000000002';

const SECOND = '41000000-0000-0000-0000-000000000002';

const FIXTURE = `
  ${REGISTRIES_FIXTURE}
  delete from public.memberships;
  insert into public.suppliers (id, display_name) values ('${SECOND}', 'שני');
  insert into public.registries (id, name, owner_unit_id)
    values ('${OTHER_REGISTRY}', 'מאגר אחר', '${UNIT_2}');
  insert into public.registry_versions (id, registry_id) values
    ('${OTHER_VERSION}', '${OTHER_REGISTRY}');
  insert into public.memberships (id, supplier_id, registry_version_id, source_page,
    review_status) values
    ('${MINE}', '${SUPPLIER}', '${VERSION}', 1, 'needs_review'),
    ('${REMOVED}', '${SECOND}', '${VERSION}', 2, 'removed'),
    ('${OTHER}', '${SUPPLIER}', '${OTHER_VERSION}', 1, 'needs_review');
`;

const ROWS = `select id, review_status, note, verified_by from public.memberships`;

describe('registries/memberships/decide answers as decide_membership did', () => {
  let h: Harness;
  let compare: ReturnType<typeof recorded>;
  before(async () => {
    h = await harness();
    await h.pg.exec(FIXTURE);
    compare = recorded('api-registry-memberships', parity(h, [ROWS], '/registries'));
  });
  after(async () => {
    await h.close();
  });

  it('decides a membership the same way for every role', async () => {
    const decisions: [boolean, string | null][] = [
      [false, null],
      [false, ' '],
      [false, 'א'],
      [false, 'א'.repeat(501)],
      [true, 'א'.repeat(501)],
      [false, ' לא מופיע במסמך '],
      [true, null],
      [true, 'נבדק'],
    ];
    const memberships = [MINE, REMOVED, OTHER, MISSING];
    for (const [role, user] of Object.entries(USERS)) {
      for (const [approve, note] of decisions) {
        for (const membership of memberships) {
          const sql = "select 'ok' as v from (select public.decide_membership($1, $2, $3)) s";
          const before = await compare.old(user, sql, [membership, approve, note]);
          const body = { membership, approve, note };
          const after = await compare.route(user, '/memberships/decide', body);
          const label = `${role}, ${String(approve)}, ${String(note)}, ${membership}`;
          assert.deepEqual(after, before, label);
        }
      }
    }
  });

  it('answers 400 for a bad body', async () => {
    const token = await h.token(USERS.admin);
    const post = (body: unknown) =>
      h.request('/registries/memberships/decide', token, {
        method: 'POST',
        body: JSON.stringify(body),
      });
    assert.equal((await post({ membership: MINE })).status, 400);
    assert.equal((await post({ membership: 'x', approve: true })).status, 400);
  });
});
