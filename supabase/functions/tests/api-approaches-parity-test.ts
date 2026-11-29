import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';

import { SUPPLIER, UNIT_1, USERS } from '../../tests/access-fixture.ts';
import { as } from '../../tests/pglite.ts';
import { OTHER_SUPPLIER, SUPPLIER_ACCOUNT_FIXTURE } from '../../tests/supplier-account-fixture.ts';
import { harness, type Harness } from './api-support.ts';

// record_supplier_approaches, extend_approach_deadline and record_approach_answer against
// the new routes: two identical requests, the old function on one and the route on the
// other, for every role. Same outcome, same rows (server-layer guide, section 4).

const OLD = '50000000-0000-0000-0000-0000000000a1';
const NEW = '50000000-0000-0000-0000-0000000000a2';
const STATUS_CODE: Record<number, string> = { 403: '42501', 404: 'P0002' };

const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toLocaleDateString('sv-SE', {
    timeZone: 'Asia/Jerusalem',
  });

type Call = [sql: string, args: (request: string) => unknown[]];

interface Step {
  readonly old: Call;
  readonly path: string;
  readonly body: (request: string) => Promise<unknown>;
}

describe('approach routes match the SQL functions', () => {
  let h: Harness;
  before(async () => {
    h = await harness(SUPPLIER_ACCOUNT_FIXTURE);
    await h.pg.exec(`insert into public.engagement_requests
      (id, unit_id, subject, estimated_value, value_includes_vat) values
      ('${OLD}', '${UNIT_1}', 'בקשה', 5000, false), ('${NEW}', '${UNIT_1}', 'בקשה', 5000, false)`);
  });
  beforeEach(async () => {
    await h.pg.exec(`
      delete from public.approach_responses;
      delete from public.supplier_approaches;
      update public.engagement_requests set status = 'submitted' where id in ('${OLD}', '${NEW}');`);
  });
  after(async () => {
    await h.close();
  });

  async function old(user: string, [sql, args]: Call) {
    try {
      const { rows } = await as(h.pg, user, () =>
        h.pg.query<{ v: unknown }>(`select ${sql} as v`, args(OLD)),
      );
      const value = rows[0]?.v;
      return typeof value === 'number' ? `ok ${String(value)}` : 'ok';
    } catch (error) {
      const { code, message } = error as { code?: string; message: string };
      return /^(invalid|reason):/u.test(message) ? message : String(code);
    }
  }
  async function now(user: string, path: string, body: unknown) {
    const init = { method: 'POST', body: JSON.stringify(body) };
    const response = await h.request(`/approaches/${path}`, await h.token(user), init);
    const json = (await response.json()) as { message?: string; count?: number };
    if (response.ok) return json.count === undefined ? 'ok' : `ok ${String(json.count)}`;
    const message = json.message ?? '';
    if (/^(invalid|reason):/u.test(message)) return message;
    return STATUS_CODE[response.status] ?? message;
  }
  async function state(request: string) {
    const approaches = await h.pg.query(
      `select supplier_id, channel, approached_on::text, respond_by::text, deadline_note
      from public.supplier_approaches where request_id = $1 order by supplier_id`,
      [request],
    );
    const answers = await h.pg.query(
      `select a.supplier_id, x.answer, x.offer_amount::float, x.offer_includes_vat,
        x.decline_reason, x.note, x.source, x.received_on::text
      from public.approach_responses x join public.supplier_approaches a on a.id = x.approach_id
      where a.request_id = $1 order by a.supplier_id`,
      [request],
    );
    return { approaches: approaches.rows, answers: answers.rows };
  }
  const results: string[] = [];
  async function same(steps: readonly Step[], label: string, setup = () => Promise.resolve()) {
    for (const [role, user] of Object.entries(USERS)) {
      await setup();
      for (const [i, step] of steps.entries()) {
        const before = await old(user, step.old);
        const after = await now(user, step.path, await step.body(NEW));
        assert.equal(after, before, `${label}: ${role}, step ${String(i + 1)}`);
      }
      const saved = await state(OLD);
      assert.deepEqual(await state(NEW), saved, `${label}: ${role}`);
      results.push(`${label} ${role} ${String(saved.approaches.length)}`);
      await h.pg.exec(
        `delete from public.approach_responses; delete from public.supplier_approaches;`,
      );
    }
  }

  const record = (suppliers: string[], channel: string, due: string | null): Step => ({
    old: [
      'public.record_supplier_approaches($1, $2::uuid[], $3, $4)',
      (request) => [request, suppliers, channel, due],
    ],
    path: 'record',
    body: (request) => Promise.resolve({ request, suppliers, channel, respondBy: due }),
  });
  const extend = (due: string, reason: string): Step => ({
    old: ['public.extend_approach_deadline($1, $2, $3)', (request) => [request, due, reason]],
    path: 'extend',
    body: (request) => Promise.resolve({ request, respondBy: due, reason }),
  });
  const approachOf = async (request: string) => {
    const { rows } = await h.pg.query<{ id: string }>(
      'select id from public.supplier_approaches where request_id = $1 and supplier_id = $2',
      [request, SUPPLIER],
    );
    return rows[0]?.id ?? '00000000-0000-0000-0000-000000000000';
  };
  const answer = (fields: Record<string, unknown>): Step => {
    const snake: Record<string, unknown> = {
      received_on: day(0),
      note: 'התקבל במייל',
      answer: 'offer',
      offer_amount: '120000.50',
      offer_includes_vat: true,
      ...fields,
    };
    return {
      old: [
        'public.record_approach_answer($1::jsonb)',
        () => [JSON.stringify({ ...snake, approach_id: approachIds.old })],
      ],
      path: 'answer',
      body: async (request) => {
        const base = {
          approachId: await approachOf(request),
          receivedOn: snake.received_on,
          note: snake.note,
          answer: snake.answer,
        };
        return snake.answer === 'offer'
          ? { ...base, offerAmount: snake.offer_amount, offerIncludesVat: snake.offer_includes_vat }
          : { ...base, declineReason: snake.decline_reason };
      },
    };
  };
  const approachIds = { old: '' };
  /** Approaches to both suppliers on both requests, written as the owner. */
  const seeded = () =>
    h.pg.exec(`insert into public.supplier_approaches (request_id, supplier_id, approached_on,
      channel, respond_by) select r, s, '${day(0)}', 'portal', '${day(7)}'
      from unnest(array['${OLD}', '${NEW}']::uuid[]) r,
        unnest(array['${SUPPLIER}', '${OTHER_SUPPLIER}']::uuid[]) s`);

  it('records approaches the same way', async () => {
    results.length = 0;
    await same(
      [
        record([SUPPLIER], 'portal', day(0)),
        record([SUPPLIER], 'portal', day(91)),
        record([SUPPLIER], 'portal', '2026-02-30'),
        record([SUPPLIER], 'portal', null),
        record([SUPPLIER, OTHER_SUPPLIER, SUPPLIER], 'portal', day(7)),
        record([SUPPLIER], 'email', null),
      ],
      'record',
    );
    assert.ok(results.includes('record editor 2'), 'the editor recorded approaches');
  });

  it('refuses a closed request the same way', async () => {
    await h.pg.exec(`update public.engagement_requests set status = 'cancelled'
      where id in ('${OLD}', '${NEW}')`);
    await same([record([SUPPLIER], 'email', null)], 'closed');
  });

  it('moves deadlines the same way', async () => {
    await same(
      [extend(day(9), 'ab'), extend(day(5), 'ביקשו עוד זמן'), extend(day(9), ' ביקשו עוד זמן ')],
      'extend',
      async () => {
        await seeded();
      },
    );
  });

  it('refuses to move deadlines when none is running, the same way', async () => {
    await same([extend(day(9), 'ביקשו עוד זמן')], 'extend none');
  });

  it('records answers the same way', async () => {
    const steps: Step[] = [
      answer({ offer_amount: '0' }),
      answer({ offer_amount: '12,000' }),
      answer({ received_on: day(1) }),
      answer({ received_on: day(-1) }),
      answer({ received_on: '2026-02-30' }),
      answer({ answer: 'declined', decline_reason: 'other', note: ' ' }),
      answer({}),
      answer({ answer: 'declined', decline_reason: 'no_capacity' }),
    ];
    for (const [role, user] of Object.entries(USERS)) {
      await seeded();
      for (const [i, step] of steps.entries()) {
        approachIds.old = await approachOf(OLD);
        const before = await old(user, step.old);
        const after = await now(user, step.path, await step.body(NEW));
        assert.equal(after, before, `answer: ${role}, step ${String(i + 1)}`);
      }
      const saved = await state(OLD);
      assert.deepEqual(await state(NEW), saved, `answer: ${role}`);
      if (role === 'editor') assert.equal(saved.answers.length, 1, 'the editor saved an answer');
      await h.pg.exec(
        `delete from public.approach_responses; delete from public.supplier_approaches;`,
      );
    }
  });
});
