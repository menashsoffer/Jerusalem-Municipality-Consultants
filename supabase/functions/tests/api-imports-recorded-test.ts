import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { REGISTRY, SUPPLIER, USERS, VERSION } from '../../tests/access-fixture.ts';
import { parity, recorded } from './api-parity-support.ts';
import { harness, type Harness } from './api-support.ts';
import { replayDay } from './golden-support.ts';

replayDay('api-imports');

// stage_excel_import, decide_import_rows and apply_import_batch against the routes: the old
// function from a state (rolled back), then the route from the same state, for every role.
// Same answer, same rows (server-layer guide, section 4).

const ROWS = [
  { row_number: 2, raw: { name: 'ספק' }, edited: { name: 'ספק', phone: '021234567' } },
  {
    row_number: 3,
    raw: { name: 'חדש' },
    edited: { name: 'חדש', scheme: 'personal_id', value: '012345678' },
  },
  {
    row_number: 4,
    raw: { name: 'חדש נוסף' },
    edited: { name: 'חדש נוסף', entity_kind: '', scheme: 'personal_id', value: '000001234' },
  },
];
const STAGE = 'select public.stage_excel_import($1) as v';
const DECIDE = 'select public.decide_import_rows($1) as v';
const APPLY = 'select public.apply_import_batch($1) as v';
const MISSING = '40000000-0000-0000-0000-0000000000ff';

describe('Excel import routes answer as the SQL functions did', () => {
  let h: Harness;
  let serial = 0;
  before(async () => {
    h = await harness();
  });
  after(async () => {
    await h.close();
  });

  /** A file hash with its object in the bucket. */
  async function digest(withFile = true) {
    const hash = (++serial).toString(16).padStart(64, '0');
    if (withFile) {
      await h.pg.query(
        `insert into storage.objects (bucket_id, name, metadata)
        values ('source-files', $1, '{"size": 500}')`,
        [`excel/${hash}.xlsx`],
      );
    }
    return hash;
  }
  const batch = (hash: string, extra: Record<string, unknown> = {}) => ({
    file_name: 'source.xlsx',
    storage_path: `excel/${hash}.xlsx`,
    content_sha256: hash,
    registry_id: REGISTRY,
    registry_version_id: VERSION,
    rows: ROWS,
    ...extra,
  });
  /** The rows a hash left behind, without ids and times. */
  const tablesOf = (hash: string) => [
    `select b.status, b.row_count, b.script_name from public.import_batches b
      join public.source_documents d on d.id = b.source_document_id
      where d.content_sha256 = '${hash}'`,
    `select r.row_number, r.decision, r.status, r.error, r.reviewer_note, r.edited,
        r.target_supplier_id is not null as targeted, r.decided_by, r.decided_at is not null as at
      from public.import_rows r join public.import_batches b on b.id = r.batch_id
      join public.source_documents d on d.id = b.source_document_id
      where d.content_sha256 = '${hash}'`,
    `select m.name_as_published from public.memberships m
      join public.import_rows r on r.id = m.import_row_id
      join public.import_batches b on b.id = r.batch_id
      join public.source_documents d on d.id = b.source_document_id
      where d.content_sha256 = '${hash}'`,
  ];
  /** An answer without the ids that differ between two runs. */
  function same(answer: unknown): unknown {
    if (typeof answer !== 'object' || answer === null || Array.isArray(answer)) return answer;
    const {
      batch_id: id,
      rows,
      source_document_id: doc,
      ...rest
    } = answer as Record<string, unknown>;
    const kept = Array.isArray(rows)
      ? rows.map((r) => (r as { candidates: unknown }).candidates)
      : rows;
    return { ...rest, batch: id === null ? null : typeof id, doc: typeof doc, rows: kept };
  }
  /** Stages a batch as the admin through the route, and gives its ids. */
  async function staged(extra: Record<string, unknown> = {}) {
    const hash = await digest();
    const response = await h.request('/imports/excel/stage', await h.token(USERS.admin), {
      method: 'POST',
      body: JSON.stringify({ batch: batch(hash, extra) }),
    });
    assert.equal(response.status, 200);
    const body = (await response.json()) as { batch_id: string; rows: { row_id: number }[] };
    return { hash, id: body.batch_id, rows: body.rows.map((r) => r.row_id) };
  }
  const decisions = (rows: number[]) => [
    { row_id: rows[0], decision: 'link', target_supplier_id: SUPPLIER, edited: ROWS[0]?.edited },
    { row_id: rows[1], decision: 'new', edited: ROWS[1]?.edited },
    { row_id: rows[2], decision: 'new', edited: ROWS[2]?.edited },
  ];

  it('stages a batch the same way for every role', async () => {
    for (const [role, user] of Object.entries(USERS)) {
      const hash = await digest();
      const p = recorded('api-imports', parity(h, tablesOf(hash), '/imports'));
      const input = batch(hash);
      const old = await p.old(user, STAGE, [input]);
      const route = await p.route(user, '/excel/stage', { batch: input });
      assert.deepEqual(same(route.answer), same(old.answer), role);
      assert.deepEqual(route.left, old.left, role);
      if (role === 'admin') assert.equal((same(route.answer) as { batch: string }).batch, 'string');
    }
  });

  it('refuses an invalid batch with the same reason and writes nothing', async () => {
    const hash = await digest();
    const lone = await digest(false);
    const p = recorded('api-imports', parity(h, tablesOf(hash), '/imports'));
    const row = (edited: unknown, row_number: unknown = 1) => ({ row_number, raw: {}, edited });
    const cases: Record<string, unknown>[] = [
      batch(hash, { file_name: 'macros.xlsm' }),
      batch(hash, { file_name: '=cmd.xlsx' }),
      batch(hash, { content_sha256: null }),
      batch(hash, { storage_path: `excel/${'f'.repeat(64)}.xlsx` }),
      batch(hash, { rows: [] }),
      batch(hash, { rows: Array.from({ length: 5001 }, () => row({ name: 'א' })) }),
      batch(hash, { rows: [row({ name: '=HYPERLINK("x")' })] }),
      batch(hash, { rows: [row({ name: '<script>x</script>' })] }),
      batch(hash, { rows: [row({ name: 'א‮ב' })] }),
      batch(hash, { rows: [row({ owner: 'x' })] }),
      batch(hash, { rows: [row({ name: 'א', phone: 5 })] }),
      batch(hash, { rows: [row({ name: 'א' }, 0)] }),
      batch(hash, { rows: [row({ name: 'א' }, 'x')] }),
      batch(hash, { registry_version_id: MISSING }),
      batch(hash, { registry_id: null }),
      batch(lone), // a file that is not in the bucket
      { rows: ROWS },
    ];
    for (const input of cases) {
      const old = await p.old(USERS.admin, STAGE, [input]);
      const route = await p.route(USERS.admin, '/excel/stage', { batch: input });
      assert.equal(typeof old.answer, 'string', JSON.stringify(input).slice(0, 80));
      assert.deepEqual(route.answer, old.answer, JSON.stringify(input).slice(0, 80));
      assert.deepEqual(route.left, [[], [], []]);
    }
    assert.equal(
      (await p.route(USERS.admin, '/excel/stage', { batch: batch(lone) })).answer,
      'reason:import_file_missing',
    );
  });

  it('answers a repeated file, a reopened batch and an unknown batch like the function', async () => {
    const first = await staged();
    const p = recorded('api-imports', parity(h, tablesOf(first.hash), '/imports'));
    for (const input of [batch(first.hash), { batch_id: first.id }, { batch_id: MISSING }]) {
      const old = await p.old(USERS.admin, STAGE, [input]);
      const route = await p.route(USERS.admin, '/excel/stage', { batch: input });
      assert.deepEqual(same(route.answer), same(old.answer), JSON.stringify(input).slice(0, 60));
      assert.deepEqual(route.left, old.left);
    }
    // Read raw: a recorded route answer numbers its ids (golden-support.ts, stable()).
    const again = await h.request('/imports/excel/stage', await h.token(USERS.admin), {
      method: 'POST',
      body: JSON.stringify({ batch: batch(first.hash) }),
    });
    assert.equal(((await again.json()) as { batch_id: string }).batch_id, first.id);
    assert.equal(
      (await p.route(USERS.admin, '/excel/stage', { batch: { batch_id: MISSING } })).answer,
      'reason:import_batch_missing',
    );
    // A hash with a document but no batch answers the document.
    const hash = await digest();
    await h.pg.query(
      `insert into public.source_documents (file_name, content_sha256, storage_path)
      values ('x.xlsx', $1, $2)`,
      [hash, `excel/${hash}.xlsx`],
    );
    const q = recorded('api-imports', parity(h, tablesOf(hash), '/imports'));
    const old = await q.old(USERS.admin, STAGE, [batch(hash)]);
    const route = await q.route(USERS.admin, '/excel/stage', { batch: batch(hash) });
    assert.deepEqual(same(route.answer), same(old.answer));
    assert.deepEqual((route.answer as { batch_id: unknown }).batch_id, null);
  });

  it('decides the same way for every role', async () => {
    for (const [role, user] of Object.entries(USERS)) {
      const run = await staged();
      const p = recorded('api-imports', parity(h, tablesOf(run.hash), '/imports'));
      const input: Record<string, unknown>[] = decisions(run.rows);
      input[2] = { row_id: run.rows[2], decision: 'skip', note: 'כפול', edited: ROWS[2]?.edited };
      const old = await p.old(user, DECIDE, [input]);
      const route = await p.route(user, '/excel/decide', { decisions: input });
      assert.deepEqual(route.answer, old.answer, role);
      assert.deepEqual(route.left, old.left, role);
      if (role === 'admin') assert.equal(route.answer, 3);
    }
  });

  it('refuses an invalid decision or a decided row and changes no row of the request', async () => {
    const run = await staged();
    const p = recorded('api-imports', parity(h, tablesOf(run.hash), '/imports'));
    const [a = 0, b = 0] = run.rows;
    const edited = { name: 'ספק' };
    const good = { row_id: a, decision: 'new', edited };
    const cases: unknown[][] = [
      [good, { row_id: b, decision: 'delete', edited }],
      [good, { row_id: b, decision: 'link', edited }],
      [good, { row_id: b, decision: 'new', target_supplier_id: SUPPLIER, edited }],
      [good, { row_id: b, decision: 'link', target_supplier_id: MISSING, edited }],
      [good, { row_id: b, decision: 'new', edited: { name: '=SUM(A1)' } }],
      [good, { row_id: b, decision: 'skip', note: 'x', edited }],
      [good, { row_id: 999999, decision: 'hold', edited }],
      [good, {}],
    ];
    for (const input of cases) {
      const old = await p.old(USERS.admin, DECIDE, [input]);
      const route = await p.route(USERS.admin, '/excel/decide', { decisions: input });
      assert.equal(typeof old.answer, 'string', JSON.stringify(input).slice(0, 80));
      assert.deepEqual(route.answer, old.answer, JSON.stringify(input).slice(0, 80));
      assert.deepEqual(route.left, old.left);
    }
    // The first decision commits; deciding the same row again is refused.
    await p.route(USERS.admin, '/excel/decide', {
      decisions: [{ ...good, decision: 'skip', note: 'כפול' }],
    });
    const old = await p.old(USERS.admin, DECIDE, [[good]]);
    const route = await p.route(USERS.admin, '/excel/decide', { decisions: [good] });
    assert.equal(old.answer, 'reason:already_decided');
    assert.deepEqual(route, old);
  });

  it('applies a batch with a failing row the same way for every role', async () => {
    for (const [role, user] of Object.entries(USERS)) {
      const run = await staged();
      await h.request('/imports/excel/decide', await h.token(USERS.admin), {
        method: 'POST',
        body: JSON.stringify({ decisions: decisions(run.rows) }),
      });
      const p = recorded('api-imports', parity(h, tablesOf(run.hash), '/imports'));
      const old = await p.old(user, APPLY, [run.id]);
      const route = await p.route(user, '/excel/apply', { batch: run.id });
      assert.deepEqual(route.answer, old.answer, role);
      assert.deepEqual(route.left, old.left, role);
      if (role === 'admin') {
        assert.deepEqual(route.answer, { promoted: 2, failed: 1, pending: 1 });
        assert.ok(route.left[1]?.some((r) => r.includes('reason:identifier_taken')));
      }
    }
  });

  it('answers 404 for an unknown or non-Excel batch, and 401 without a token', async () => {
    const other = (
      await h.pg.query<{ id: string }>(
        "insert into public.import_batches (script_name) values ('pool_file') returning id",
      )
    ).rows[0]?.id;
    const p = recorded('api-imports', parity(h, [], '/imports'));
    for (const id of [MISSING, other ?? '']) {
      const old = await p.old(USERS.admin, APPLY, [id]);
      const route = await p.route(USERS.admin, '/excel/apply', { batch: id });
      assert.equal(old.answer, 'reason:import_batch_missing');
      assert.deepEqual(route.answer, old.answer);
    }
    for (const path of ['stage', 'decide', 'apply']) {
      const init = { method: 'POST', body: '{}' };
      assert.equal((await h.request(`/imports/excel/${path}`, undefined, init)).status, 401);
    }
  });

  it('answers a decide and a stage body with the shape the site sends', async () => {
    const token = await h.token(USERS.admin);
    for (const [path, body] of [
      ['stage', { batch: 5 }],
      ['stage', { batch: {}, extra: 1 }],
      ['decide', { decisions: 'x' }],
      ['apply', { batch: 'nope' }],
    ] as const) {
      const init = { method: 'POST', body: JSON.stringify(body) };
      assert.equal((await h.request(`/imports/excel/${path}`, token, init)).status, 400, path);
    }
  });
});
