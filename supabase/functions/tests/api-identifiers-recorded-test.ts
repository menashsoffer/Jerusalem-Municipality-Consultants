import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { USERS } from '../../tests/access-fixture.ts';
import { CHANGE_FIXTURE } from '../../tests/supplier-change-fixture.ts';
import { parity, recorded, type Outcome } from './api-parity-support.ts';
import { harness, type Harness } from './api-support.ts';
import { replayDay } from './golden-support.ts';

replayDay('api-identifiers');

// identifiers/kinds/suggest and identifiers/kinds/decide for every role, against what
// suggest_supplier_kinds and decide_kind_suggestion answered on identical rows (recorded()).
// The old functions raised PostgREST's PT403 and PT404; the private ones raise 42501 and
// P0002, which the api answers with the same 403 and 404.

const POSTGREST: Record<string, string> = { PT403: '42501', PT404: 'P0002' };
const MISSING = '43000000-0000-0000-0000-0000000000ff';

const TABLES = [
  `select supplier_id, suggested_kind, strength, status, decided_by from public.kind_suggestions`,
  `select id, entity_kind from public.suppliers`,
  `select supplier_id, change_kind, new_value, reason, outcome, status
    from public.supplier_change_requests`,
];

function same(outcome: Outcome): Outcome {
  const answer = outcome.answer;
  if (typeof answer === 'string') return { ...outcome, answer: POSTGREST[answer] ?? answer };
  return outcome;
}

describe('identifier routes answer as suggest_supplier_kinds and decide_kind_suggestion did', () => {
  let h: Harness;
  let suppliers = 0;
  let p: ReturnType<typeof recorded>;
  before(async () => {
    h = await harness();
    await h.pg.exec(CHANGE_FIXTURE);
    p = recorded('api-identifiers', parity(h, TABLES, '/identifiers'));
  });
  after(async () => {
    await h.close();
  });

  /** A supplier of unknown kind; fixed ids keep the recorded rows in order on every run. */
  async function unknownSupplier(name: string) {
    const id = `43000000-0000-0000-0000-${String(++suppliers).padStart(12, '0')}`;
    await h.pg.query(
      `insert into public.suppliers (id, display_name, entity_kind) values ($1, $2, 'unknown')`,
      [id, name],
    );
    return id;
  }

  /** A suggestion for a new supplier: waiting, already decided, or for a known kind. */
  async function suggestion(state: 'pending' | 'rejected' | 'known' | 'missing') {
    if (state === 'missing') return MISSING;
    const supplier = await unknownSupplier(`חברה ${String(suppliers)} בע"מ`);
    if (state === 'known') {
      await h.pg.query(`update public.suppliers set entity_kind = 'company' where id = $1`, [
        supplier,
      ]);
    }
    const { rows } = await h.pg.query<{ id: string }>(
      `insert into public.kind_suggestions (supplier_id, suggested_kind, strength, reasons, status)
       values ($1, 'company', 'medium', '[{"source": "name"}]', $2) returning id`,
      [supplier, state === 'rejected' ? 'rejected' : 'pending'],
    );
    return rows[0]?.id ?? '';
  }

  it('runs the suggestions the same way for every role', async () => {
    for (const [role, user] of Object.entries(USERS)) {
      await unknownSupplier('מרכז הסעות בע"מ');
      await unknownSupplier('עמותת עזרה לשכן');
      const before = same(await p.old(user, 'select public.suggest_supplier_kinds() as v', []));
      const after = await p.route(user, '/kinds/suggest', {});
      assert.deepEqual(after, before, role);
    }
  });

  it('decides a suggestion the same way for every role', async () => {
    const states = ['pending', 'rejected', 'known', 'missing'] as const;
    for (const [role, user] of Object.entries(USERS)) {
      for (const state of states) {
        for (const accept of [true, false]) {
          const target = await suggestion(state);
          const sql = 'select public.decide_kind_suggestion($1, $2) as v';
          const before = same(await p.old(user, sql, [target, accept]));
          const after = await p.route(user, '/kinds/decide', { target, accept });
          const answer = (after.answer as { status?: string }).status ?? after.answer;
          assert.deepEqual({ ...after, answer }, before, `${role}, ${state}, ${String(accept)}`);
        }
      }
    }
  });

  it('answers 400 for a bad body', async () => {
    const token = await h.token(USERS.admin);
    const response = await h.request('/identifiers/kinds/decide', token, {
      method: 'POST',
      body: JSON.stringify({ target: 'x', accept: true }),
    });
    assert.equal(response.status, 400);
  });
});
