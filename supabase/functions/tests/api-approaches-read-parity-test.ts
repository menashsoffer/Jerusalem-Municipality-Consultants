import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';

import { SUPPLIER, UNIT_1, USERS } from '../../tests/access-fixture.ts';
import { as } from '../../tests/pglite.ts';
import {
  OTHER_SUPPLIER,
  PEOPLE,
  SUPPLIER_ACCOUNT_FIXTURE,
} from '../../tests/supplier-account-fixture.ts';
import { harness, type Harness } from './api-support.ts';

// request_approaches, last_approaches and award_engagement_request against the new routes:
// the old function on one request and the route on an identical one, for every role and for
// supplier accounts. Same outcome, same rows (server-layer guide, section 4).

const OLD = '50000000-0000-0000-0000-0000000000b1';
const NEW = '50000000-0000-0000-0000-0000000000b2';
const CALLERS = { ...USERS, supplier: PEOPLE.owner, otherSupplier: PEOPLE.otherOwner };
const STATUS_CODE: Record<number, string> = { 400: '22023', 403: '42501', 404: 'P0002' };

const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toLocaleDateString('sv-SE', {
    timeZone: 'Asia/Jerusalem',
  });

const snake = (key: string) => key.replace(/[A-Z]/gu, (c) => `_${c.toLowerCase()}`);

/** The old jsonb and the new camelCase shapes in one key order, without ids and times. */
function comparable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(comparable);
  if (value === null || typeof value !== 'object') return value;
  const skip = new Set(['id', 'created_at', 'withdrawn_at']);
  return Object.fromEntries(
    Object.entries(value)
      .map(([key, inner]) => [snake(key), comparable(inner)] as const)
      .filter(([key]) => !skip.has(key))
      .sort(([a], [b]) => a.localeCompare(b)),
  );
}

describe('approach reading and award routes match the SQL functions', () => {
  let h: Harness;
  before(async () => {
    h = await harness(SUPPLIER_ACCOUNT_FIXTURE);
    await h.pg.exec(`insert into public.engagement_requests
      (id, unit_id, subject, estimated_value, value_includes_vat) values
      ('${OLD}', '${UNIT_1}', 'בקשה', 5000, false), ('${NEW}', '${UNIT_1}', 'בקשה', 5000, false)`);
  });
  beforeEach(() => reset('offer'));
  after(async () => {
    await h.close();
  });

  /** SUPPLIER answered before its deadline (sealed), OTHER_SUPPLIER after it closed. */
  async function reset(sealedAnswer: 'offer' | 'declined') {
    const sealed =
      sealedAnswer === 'offer'
        ? `'offer', 40000, true, null, 'הערה'`
        : `'declined', null, null, 'other', 'אין זמן'`;
    await h.pg.exec(`
      delete from public.approach_responses;
      update public.engagement_requests set status = 'submitted', awarded_approach_id = null,
        awarded_at = null, awarded_by = null, award_note = null, supplier_id = null
      where id in ('${OLD}', '${NEW}');
      delete from public.supplier_approaches;
      insert into public.supplier_approaches (request_id, supplier_id, approached_on, channel,
        respond_by)
      select r, s.id, s.approached::date, 'portal', s.due::date
      from unnest(array['${OLD}', '${NEW}']::uuid[]) r, (values
        ('${SUPPLIER}'::uuid, '${day(-3)}', '${day(3)}'),
        ('${OTHER_SUPPLIER}'::uuid, '${day(-10)}', '${day(-1)}')) s(id, approached, due);
      insert into public.approach_responses (approach_id, answer, offer_amount,
        offer_includes_vat, decline_reason, note, source, received_on)
      select a.id, ${sealed}, 'staff', '${day(-1)}'::date from public.supplier_approaches a
      where a.supplier_id = '${SUPPLIER}'
      union all
      select a.id, 'offer', 45000.5, false, null, 'הערה', 'staff', '${day(-2)}'::date
      from public.supplier_approaches a where a.supplier_id = '${OTHER_SUPPLIER}';`);
  }

  async function approachOf(request: string, supplier: string) {
    const { rows } = await h.pg.query<{ id: string }>(
      'select id from public.supplier_approaches where request_id = $1 and supplier_id = $2',
      [request, supplier],
    );
    return rows[0]?.id ?? '00000000-0000-0000-0000-000000000000';
  }

  async function old(user: string, sql: string, args: unknown[]) {
    try {
      const { rows } = await as(h.pg, user, () =>
        h.pg.query<{ v: unknown }>(`select ${sql} as v`, args),
      );
      const value = rows[0]?.v ?? null;
      return JSON.stringify(comparable(value === '' ? null : value)); // void comes back as ''
    } catch (error) {
      const { code, message } = error as { code?: string; message: string };
      return /^(invalid|reason):/u.test(message) ? message : String(code);
    }
  }
  async function now(user: string, path: string, body: unknown) {
    const init = { method: 'POST', body: JSON.stringify(body) };
    const response = await h.request(`/approaches/${path}`, await h.token(user), init);
    if (response.status === 204) return JSON.stringify(null);
    const json = (await response.json()) as { message?: string };
    if (response.ok) return JSON.stringify(comparable(json));
    const message = json.message ?? '';
    if (/^(invalid|reason):/u.test(message)) return message;
    return STATUS_CODE[response.status] ?? message;
  }

  async function awardState(request: string) {
    const { rows } = await h.pg.query<{ status: string }>(
      `select r.status, r.supplier_id, r.award_note, r.awarded_by, r.awarded_at is not null
        as dated, a.supplier_id as awarded_supplier
      from public.engagement_requests r
      left join public.supplier_approaches a on a.id = r.awarded_approach_id
      where r.id = $1`,
      [request],
    );
    return rows;
  }

  it('lists approaches and answers the same way, sealed offers included', async () => {
    for (const answer of ['offer', 'declined'] as const) {
      await reset(answer);
      for (const [role, user] of Object.entries(CALLERS)) {
        const before = await old(user, 'public.request_approaches($1)', [OLD]);
        const after = await now(user, 'list', { request: NEW });
        assert.equal(after, before, `list ${answer}: ${role}`);
      }
    }
    const editor = await now(USERS.editor, 'list', { request: NEW });
    assert.match(editor, /"sealed":true/u, 'the editor saw the sealed approach');
    assert.doesNotMatch(editor, /:40000[,}]/u, 'the sealed amount stays hidden');
  });

  it('gives the last approach date the same way', async () => {
    const lists = [[SUPPLIER, OTHER_SUPPLIER], [], Array.from({ length: 51 }, () => SUPPLIER)];
    for (const suppliers of lists) {
      for (const [role, user] of Object.entries(CALLERS)) {
        const before = await old(
          user,
          `coalesce((select jsonb_agg(to_jsonb(t) order by t.supplier_id)
            from public.last_approaches($1::uuid[]) t), '[]'::jsonb)`,
          [suppliers],
        );
        const after = await now(user, 'last', { suppliers });
        assert.equal(after, before, `last ${String(suppliers.length)}: ${role}`);
      }
    }
  });

  it('awards the same way', async () => {
    const steps: [supplier: string, note: string | null][] = [
      [SUPPLIER, null],
      [OTHER_SUPPLIER, 'x'.repeat(2001)],
      [OTHER_SUPPLIER, ' הצעה זולה '],
      [OTHER_SUPPLIER, null],
    ];
    for (const [role, user] of Object.entries(CALLERS)) {
      await reset('offer');
      for (const [i, [supplier, note]] of steps.entries()) {
        const before = await old(user, 'public.award_engagement_request($1, $2, $3)', [
          OLD,
          await approachOf(OLD, supplier),
          note,
        ]);
        const approach = await approachOf(NEW, supplier);
        const after = await now(user, 'award', { request: NEW, approach, note });
        assert.equal(after, before, `award: ${role}, step ${String(i + 1)}`);
      }
      const saved = await awardState(OLD);
      assert.deepEqual(await awardState(NEW), saved, `award: ${role}`);
      if (role === 'editor') assert.equal(saved[0]?.status, 'awarded', 'the editor awarded');
    }
  });
});
