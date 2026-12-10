import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { SUPPLIER, USERS } from '../../tests/access-fixture.ts';
import {
  DOCUMENTS,
  OTHER_SUPPLIER,
  PEOPLE,
  SUPPLIER_DOCUMENT_FIXTURE,
} from '../../tests/supplier-account-fixture.ts';
import { parity, recorded } from './api-parity-support.ts';
import { harness, type Harness } from './api-support.ts';
import { replayDay } from './golden-support.ts';

replayDay('api-portal-supplier');

// portal_supplier, portal_changes, portal_propose_change, portal_documents and
// portal_save_document against the /api/portal routes, for every role and two suppliers.
// Deleted with the old functions after the site switch.

const MISSING = '41000000-0000-0000-0000-0000000000ff';
const ROLES = { ...USERS, supplier: PEOPLE.owner, otherSupplier: PEOPLE.otherOwner };
const SOON = '2030-01-01';

const TABLES = [
  `select supplier_id, change_kind, contact_kind, old_value, new_value, reason, outcome, status,
    origin, checks, account_id is not null as account from public.supplier_change_requests`,
  `select supplier_id, kind, storage_path, valid_until, status, account_id is not null as account
    from public.supplier_documents`,
];

describe('portal supplier routes answer as the SQL functions did', () => {
  let h: Harness;
  let p: ReturnType<typeof recorded>;
  before(async () => {
    h = await harness(SUPPLIER_DOCUMENT_FIXTURE);
    p = recorded('api-portal-supplier', parity(h, TABLES, '/portal'));
    await h.pg.query(
      `insert into storage.objects (bucket_id, name) values ('supplier-documents', $1),
        ('supplier-documents', $2), ('supplier-documents', $3)`,
      [`${SUPPLIER}/fresh.pdf`, `${SUPPLIER}/again.pdf`, `${OTHER_SUPPLIER}/theirs.pdf`],
    );
  });
  after(async () => {
    await h.close();
  });

  /** The answers without ids and times, which differ between two runs. */
  const plain = (answer: unknown): unknown =>
    JSON.parse(
      JSON.stringify(answer, (key, value: unknown) =>
        ['id', 'request_id', 'created_at'].includes(key) ? 'x' : value,
      ),
    );

  const rename = (supplier: string, value: string) => ({
    supplier_id: supplier,
    kind: 'rename',
    value,
    reason: 'שם חדש לאחר מיזוג',
  });

  it('reads the file, the proposals and the documents the same for every role', async () => {
    const reads: [string, string][] = [
      ['select public.portal_supplier($1::uuid) as v', '/supplier'],
      ['select public.portal_changes($1::uuid) as v', '/changes'],
      ['select public.portal_documents($1::uuid) as v', '/documents'],
    ];
    for (const [role, user] of Object.entries(ROLES)) {
      for (const supplier of [SUPPLIER, OTHER_SUPPLIER, MISSING]) {
        for (const [sql, path] of reads) {
          const before = await p.old(user, sql, [supplier]);
          const after = await p.route(user, path, { supplier_id: supplier });
          assert.deepEqual(after.answer, before.answer, `${role} ${path} ${supplier}`);
        }
      }
    }
  });

  it('shows a supplier its own file and refuses everyone else with 404', async () => {
    for (const path of ['/supplier', '/changes', '/documents']) {
      const own = (await p.route(PEOPLE.owner, path, { supplier_id: SUPPLIER })).answer;
      assert.notEqual(own, 'reason:supplier_unavailable', path);
      for (const user of [PEOPLE.waiting, PEOPLE.otherOwner, ...Object.values(USERS)]) {
        const answer = await p.route(user, path, { supplier_id: SUPPLIER });
        assert.equal(answer.answer, 'reason:supplier_unavailable', `${path} ${user}`);
      }
      const bad = await h.request(`/portal${path}`, await h.token(PEOPLE.owner), {
        method: 'POST',
        body: JSON.stringify({ supplier_id: 'not-a-uuid' }),
      });
      assert.equal(bad.status, 404, path);
    }
  });

  it('proposes a change the same way, and stores only what the database decides', async () => {
    const cases: [string, string, object][] = [
      ['own rename', PEOPLE.owner, rename(SUPPLIER, 'חברת הניסוי בע"מ')],
      ['no reason', PEOPLE.owner, { supplier_id: SUPPLIER, kind: 'rename', value: 'שם אחר' }],
      ['kind', PEOPLE.owner, { supplier_id: SUPPLIER, kind: 'entity_kind', value: 'nonprofit' }],
      [
        'contact',
        PEOPLE.owner,
        { supplier_id: SUPPLIER, kind: 'contact', contact_kind: 'phone', value: '0527654321' },
      ],
      ['other supplier', PEOPLE.owner, rename(OTHER_SUPPLIER, 'שם זר')],
      ['waiting link', PEOPLE.waiting, rename(SUPPLIER, 'שם אחר')],
      ['staff', USERS.admin, rename(SUPPLIER, 'שם אחר')],
      ['unknown', PEOPLE.owner, rename(MISSING, 'שם אחר')],
    ];
    for (const [name, user, change] of cases) {
      const before = await p.old(user, 'select public.portal_propose_change($1::jsonb) as v', [
        JSON.stringify(change),
      ]);
      const after = await p.route(user, '/changes/propose', change);
      assert.deepEqual(after.left, before.left, name);
      assert.deepEqual(plain(after.answer), plain(before.answer), name);
      await h.pg.query("delete from public.supplier_change_requests where origin = 'supplier'");
    }
  });

  it('refuses a repeat proposal, and a sixth-and-twentieth call, like the old function', async () => {
    const change = rename(SUPPLIER, 'שם ראשון');
    const first = await p.route(PEOPLE.owner, '/changes/propose', change);
    assert.equal((first.answer as { status: string }).status, 'pending');
    const old = await p.old(PEOPLE.owner, 'select public.portal_propose_change($1::jsonb) as v', [
      JSON.stringify(change),
    ]);
    assert.equal(old.answer, 'reason:proposal_pending');
    const repeat = await p.route(PEOPLE.owner, '/changes/propose', change);
    assert.equal(repeat.answer, 'reason:proposal_pending');
    const response = await h.request('/portal/changes/propose', await h.token(PEOPLE.owner), {
      method: 'POST',
      body: JSON.stringify(change),
    });
    assert.equal(response.status, 409);
    // The supplier sees it, as its own, without the checks.
    const mine = (await p.route(PEOPLE.owner, '/changes', { supplier_id: SUPPLIER })).answer as {
      mine: boolean;
      checks?: unknown;
    }[];
    assert.equal(mine.length, 1);
    assert.equal(mine[0]?.mine, true);
    assert.equal(
      mine.some((m) => 'checks' in m),
      false,
    );
    const theirs = await p.route(PEOPLE.otherOwner, '/changes', { supplier_id: OTHER_SUPPLIER });
    assert.deepEqual(theirs.answer, []);
    await h.pg.query("delete from public.supplier_change_requests where origin = 'supplier'");
    for (let i = 0; i < 20; i++) {
      await h.pg.query("delete from public.supplier_change_requests where origin = 'supplier'");
      await p.route(PEOPLE.owner, '/changes/propose', rename(SUPPLIER, `שם מספר ${String(i)}`));
    }
    await h.pg.query("delete from public.supplier_change_requests where origin = 'supplier'");
    const limited = await p.route(PEOPLE.owner, '/changes/propose', rename(SUPPLIER, 'עוד שם'));
    assert.equal(limited.answer, 'reason:too_many_attempts');
    await h.pg
      .query("delete from private.rate_limits where bucket = 'portal_change'")
      .catch(() => undefined);
  });

  it('answers a bad proposal shape with 400', async () => {
    const bad = [
      { ...rename(SUPPLIER, 'שם'), extra: 1 },
      { ...rename(SUPPLIER, 'שם'), kind: 'delete' },
      { ...rename(SUPPLIER, 'שם'), supplier_id: 'x' },
      { supplier_id: SUPPLIER, kind: 'rename' },
    ];
    for (const body of bad) {
      const response = await h.request('/portal/changes/propose', await h.token(PEOPLE.owner), {
        method: 'POST',
        body: JSON.stringify(body),
      });
      assert.equal(response.status, 400, JSON.stringify(body));
    }
  });

  it('saves a document the same way, and replaces the earlier waiting one', async () => {
    const save = (path: string | null, until: unknown = SOON, kind = 'insurance') => ({
      supplier_id: SUPPLIER,
      kind,
      storage_path: path,
      valid_until: until,
    });
    const cases: [string, string, object][] = [
      ['own', PEOPLE.owner, save(`${SUPPLIER}/fresh.pdf`)],
      ['bad kind', PEOPLE.owner, save(`${SUPPLIER}/fresh.pdf`, SOON, 'passport')],
      ['nonprofit kind', PEOPLE.owner, save(`${SUPPLIER}/fresh.pdf`, SOON, 'proper_management')],
      ['bad date', PEOPLE.owner, save(`${SUPPLIER}/fresh.pdf`, '30/01/2030')],
      ['impossible date', PEOPLE.owner, save(`${SUPPLIER}/fresh.pdf`, '2030-02-30')],
      ['past date', PEOPLE.owner, save(`${SUPPLIER}/fresh.pdf`, '2020-01-01')],
      ['far date', PEOPLE.owner, save(`${SUPPLIER}/fresh.pdf`, '2090-01-01')],
      ['no file', PEOPLE.owner, save(null)],
      ['missing file', PEOPLE.owner, save(`${SUPPLIER}/none.pdf`)],
      ['other folder', PEOPLE.owner, save(`${OTHER_SUPPLIER}/theirs.pdf`)],
      [
        'other supplier',
        PEOPLE.owner,
        { ...save(`${OTHER_SUPPLIER}/theirs.pdf`), supplier_id: OTHER_SUPPLIER },
      ],
      ['waiting link', PEOPLE.waiting, save(`${SUPPLIER}/fresh.pdf`)],
      ['staff', USERS.admin, save(`${SUPPLIER}/fresh.pdf`)],
    ];
    for (const [name, user, document] of cases) {
      const before = await p.old(user, 'select public.portal_save_document($1::jsonb) as v', [
        JSON.stringify(document),
      ]);
      const after = await p.route(user, '/documents/save', document);
      assert.deepEqual(after.left, before.left, name);
      assert.deepEqual(plain(after.answer), plain(before.answer), name);
    }
    // The route kept fresh.pdf above; a newer upload of the same kind replaces it.
    const saved = await p.route(PEOPLE.owner, '/documents/save', save(`${SUPPLIER}/again.pdf`));
    assert.equal((saved.answer as { status: string }).status, 'pending');
    const { rows } = await h.pg.query<{ id: string; status: string }>(
      'select id, status from public.supplier_documents where id = $1',
      [DOCUMENTS.pending],
    );
    assert.equal(rows[0]?.status, 'replaced');
    const listed = (await p.route(PEOPLE.owner, '/documents', { supplier_id: SUPPLIER }))
      .answer as { documents: { status: string; reviewed_by?: unknown }[] };
    assert.equal(
      listed.documents.some((d) => d.status === 'replaced'),
      false,
    );
    assert.equal(
      listed.documents.some((d) => 'reviewed_by' in d),
      false,
    );
  });

  it('refuses a second save of a path, so the read-back by path finds one row', async () => {
    // storage_path is unique (20261122170000), so portal_document_saved(path) can only find the
    // row this request inserted; a repeat is refused before any read-back, as by the old function.
    const again = {
      supplier_id: SUPPLIER,
      kind: 'insurance',
      storage_path: `${SUPPLIER}/again.pdf`,
      valid_until: SOON,
    };
    const before = await p.old(PEOPLE.owner, 'select public.portal_save_document($1::jsonb) as v', [
      JSON.stringify(again),
    ]);
    const after = await p.route(PEOPLE.owner, '/documents/save', again);
    assert.deepEqual(after.left, before.left);
    assert.deepEqual(plain(after.answer), plain(before.answer));
    const { rows } = await h.pg.query(
      'select 1 from public.supplier_documents where storage_path = $1',
      [again.storage_path],
    );
    assert.equal(rows.length, 1);
  });
});
