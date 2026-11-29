import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { UNIT_1, UNIT_2, USERS } from '../../tests/access-fixture.ts';
import { as } from '../../tests/pglite.ts';
import { harness, type Harness } from './api-support.ts';

// The old SQL functions and the new routes, from the same starting state, for every role:
// the same outcome and the same row (server-layer guide, section 4). Deleted with the old
// functions once the site has used the new routes for a week.

const STATUS_CODE: Record<number, string> = { 403: '42501', 404: 'P0002' };
const FIELDS = `unit_id, subject, estimated_value::float as value, value_includes_vat,
  requested_exemption, status, cancel_note`;

interface Draft {
  unit_id: string;
  subject: string;
  estimated_value: number;
  value_includes_vat: boolean;
  requested_exemption: string | null;
}
const DRAFT: Draft = {
  unit_id: UNIT_1,
  subject: ' ייעוץ ארגוני ',
  estimated_value: 120000,
  value_includes_vat: true,
  requested_exemption: '3(8)',
};
const camel = (d: Draft) => ({
  subject: d.subject,
  estimatedValue: d.estimated_value,
  valueIncludesVat: d.value_includes_vat,
  requestedExemption: d.requested_exemption,
});

describe('engagement routes match the SQL functions', () => {
  let h: Harness;
  before(async () => {
    h = await harness();
  });
  after(async () => {
    await h.close();
  });

  async function old(user: string, sql: string, args: unknown[]) {
    try {
      const rows = await as(h.pg, user, () => h.pg.query<{ id?: string }>(sql, args));
      return { outcome: 'ok', id: rows.rows[0]?.id };
    } catch (error) {
      const { code, message } = error as { code?: string; message: string };
      return { outcome: /^(invalid|reason):/u.test(message) ? message : String(code) };
    }
  }
  async function now(user: string, path: string, body: unknown) {
    const init = { method: 'POST', body: JSON.stringify(body) };
    const response = await h.request(`/engagements/${path}`, await h.token(user), init);
    if (response.ok) {
      const text = await response.text();
      return { outcome: 'ok', id: text ? (JSON.parse(text) as { id: string }).id : undefined };
    }
    const { message } = (await response.json()) as { message: string };
    const known = /^(invalid|reason):/u.test(message);
    return { outcome: known ? message : (STATUS_CODE[response.status] ?? message) };
  }
  async function row(id: string | undefined) {
    if (id === undefined) return null;
    const result = await h.pg.query(
      `select ${FIELDS} from public.engagement_requests where id = $1`,
      [id],
    );
    return result.rows[0] ?? null;
  }
  async function seeded(status: string, unit = UNIT_1) {
    const result = await h.pg.query<{ id: string }>(
      `insert into public.engagement_requests (unit_id, subject, estimated_value,
        value_includes_vat, status) values ($1, 'בקשה קיימת', 5000, false, $2) returning id`,
      [unit, status],
    );
    return result.rows[0]?.id ?? '';
  }

  const users = Object.entries(USERS);
  const drafts: [string, Draft][] = [
    ['valid', DRAFT],
    ['other unit', { ...DRAFT, unit_id: UNIT_2 }],
    ['short subject', { ...DRAFT, subject: 'א' }],
    ['no amount', { ...DRAFT, estimated_value: 0 }],
    ['empty exemption', { ...DRAFT, requested_exemption: '' }],
  ];

  for (const [name, draft] of drafts) {
    it(`creates the same way for every role: ${name}`, async () => {
      for (const [role, user] of users) {
        const before = await old(user, 'select public.create_engagement_request($1::jsonb) as id', [
          JSON.stringify(draft),
        ]);
        const after = await now(user, 'create', { unitId: draft.unit_id, ...camel(draft) });
        assert.equal(after.outcome, before.outcome, role);
        assert.deepEqual(await row(after.id), await row(before.id), role);
      }
    });
  }

  for (const status of ['draft', 'submitted', 'approved', 'cancelled']) {
    it(`edits and cancels the same way for every role: ${status} request`, async () => {
      for (const [role, user] of users) {
        const [a, b] = [await seeded(status), await seeded(status)];
        const edit = { ...DRAFT, subject: 'נושא חדש' };
        const oldEdit = await old(user, 'select public.update_engagement_request($1, $2::jsonb)', [
          a,
          JSON.stringify(edit),
        ]);
        const newEdit = await now(user, 'update', { request: b, ...camel(edit) });
        assert.equal(newEdit.outcome, oldEdit.outcome, `${role} edit`);
        for (const note of ['א', ' לא נחוץ עוד ']) {
          const oldCancel = await old(user, 'select public.cancel_engagement_request($1, $2)', [
            a,
            note,
          ]);
          const newCancel = await now(user, 'cancel', { request: b, note });
          assert.equal(newCancel.outcome, oldCancel.outcome, `${role} cancel "${note}"`);
        }
        assert.deepEqual(await row(b), await row(a), role);
      }
    });
  }

  it('answers an unknown request the same way', async () => {
    const missing = '50000000-0000-0000-0000-000000000099';
    const before = await old(USERS.editor, 'select public.cancel_engagement_request($1, $2)', [
      missing,
      'לא נחוץ',
    ]);
    const after = await now(USERS.editor, 'cancel', { request: missing, note: 'לא נחוץ' });
    assert.equal(after.outcome, before.outcome);
  });
});
