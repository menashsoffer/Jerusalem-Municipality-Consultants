import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { UNIT_1, UNIT_2, USERS } from '../../tests/access-fixture.ts';
import { harness, type Harness } from './api-support.ts';

// The /engagements routes for every role: the expected outcome of each call and the row it
// leaves, written out as literal tables (HTTP status, or the invalid:<key> the body carries).

const FIELDS = `unit_id, subject, estimated_value::float as value, value_includes_vat,
  requested_exemption, status, cancel_note`;
const DRAFT = {
  unitId: UNIT_1,
  subject: ' ייעוץ ארגוני ',
  estimatedValue: 120000,
  valueIncludesVat: true,
  requestedExemption: '3(8)',
};
const SAVED = {
  unit_id: UNIT_1,
  subject: 'ייעוץ ארגוני',
  value: 120000,
  value_includes_vat: true,
  requested_exemption: '3(8)',
  status: 'draft',
  cancel_note: null,
};
type Outcomes = Record<keyof typeof USERS, string>;
/** Same outcome for the roles listed, `refused` for everyone else. */
function only(allowed: (keyof typeof USERS)[], outcome: string, refused: string): Outcomes {
  const all = Object.keys(USERS) as (keyof typeof USERS)[];
  return Object.fromEntries(
    all.map((role) => [role, allowed.includes(role) ? outcome : refused]),
  ) as Outcomes;
}
const STAFF: (keyof typeof USERS)[] = ['admin', 'manager', 'editor'];
const ROLES = Object.keys(USERS) as (keyof typeof USERS)[];

describe('engagement routes by role', () => {
  let h: Harness;
  before(async () => {
    h = await harness();
  });
  after(async () => {
    await h.close();
  });

  async function call(user: string, path: string, body: unknown) {
    const init = { method: 'POST', body: JSON.stringify(body) };
    const response = await h.request(`/engagements/${path}`, await h.token(user), init);
    const text = await response.text();
    const json = text ? (JSON.parse(text) as { id?: string; message?: string }) : {};
    const keyed = /^(invalid|reason):/u.test(json.message ?? '');
    const failed = keyed ? json.message : String(response.status);
    return { id: json.id, outcome: response.ok ? 'ok' : failed };
  }
  async function row(id: string | undefined) {
    if (id === undefined) return null;
    const result = await h.pg.query(
      `select ${FIELDS} from public.engagement_requests where id = $1`,
      [id],
    );
    return result.rows[0] ?? null;
  }
  async function seeded(status: string) {
    const result = await h.pg.query<{ id: string }>(
      `insert into public.engagement_requests (unit_id, subject, estimated_value,
        value_includes_vat, status) values ($1, 'בקשה קיימת', 5000, false, $2) returning id`,
      [UNIT_1, status],
    );
    return result.rows[0]?.id ?? '';
  }
  async function outcomes(run: (user: string) => Promise<unknown>) {
    const result: Record<string, unknown> = {};
    for (const [role, user] of Object.entries(USERS)) result[role] = await run(user);
    return result;
  }

  const creates: [string, object, Outcomes][] = [
    ['valid', {}, only(STAFF, 'ok', '403')],
    ['other unit', { unitId: UNIT_2 }, only(['admin'], 'ok', '403')],
    ['short subject', { subject: 'א' }, only(ROLES, 'invalid:too_short', '')],
    ['no amount', { estimatedValue: 0 }, only(ROLES, 'invalid:bad_amount', '')],
    ['empty exemption', { requestedExemption: '' }, only(STAFF, 'ok', '403')],
  ];
  for (const [name, change, expected] of creates) {
    it(`creates by role: ${name}`, async () => {
      const draft = { ...DRAFT, ...change };
      const saved: Record<string, unknown> = {};
      const actual = await outcomes(async (user) => {
        const result = await call(user, 'create', draft);
        saved[user] = await row(result.id);
        return result.outcome;
      });
      assert.deepEqual(actual, expected);
      const exemption = name === 'empty exemption' ? null : '3(8)';
      const unit = name === 'other unit' ? UNIT_2 : UNIT_1;
      for (const [role, user] of Object.entries(USERS)) {
        const want = expected[role as keyof typeof USERS] === 'ok';
        const fields = { ...SAVED, unit_id: unit, requested_exemption: exemption };
        assert.deepEqual(saved[user], want ? fields : null, role);
      }
    });
  }

  /** Staff of the unit, other readers of the unit (viewer, auditor), everyone else. */
  const table = (staff: string, readers: string): Outcomes => ({
    ...only(STAFF, staff, readers),
    viewer: readers,
    auditor: readers,
    otherViewer: '404',
    pending: '404',
    blocked: '404',
  });
  const closed = 'invalid:request_closed';
  const edits: Record<string, Outcomes> = {
    draft: table('ok', '403'),
    submitted: table('ok', '403'),
    approved: table(closed, closed),
    cancelled: table(closed, closed),
  };
  const cancels: Record<string, Outcomes> = {
    draft: table('ok', '403'),
    submitted: table('ok', '403'),
    approved: table('ok', '403'),
    cancelled: table(closed, closed),
  };
  for (const status of ['draft', 'submitted', 'approved', 'cancelled']) {
    it(`edits and cancels by role: ${status} request`, async () => {
      const edit = {
        subject: 'נושא חדש',
        estimatedValue: 7000,
        valueIncludesVat: false,
        requestedExemption: null,
      };
      const seenEdit: Record<string, unknown> = {};
      const seenCancel: Record<string, unknown> = {};
      const rows: Record<string, unknown> = {};
      for (const [role, user] of Object.entries(USERS)) {
        const request = await seeded(status);
        seenEdit[role] = (await call(user, 'update', { request, ...edit })).outcome;
        const [short, done] = ['א', ' לא נחוץ עוד '];
        const refusedShort = (await call(user, 'cancel', { request, note: short })).outcome;
        seenCancel[role] = (await call(user, 'cancel', { request, note: done })).outcome;
        rows[role] = [await row(request), refusedShort];
      }
      assert.deepEqual(seenEdit, edits[status]);
      assert.deepEqual(seenCancel, cancels[status]);
      for (const role of Object.keys(USERS)) assertLeft(role, status, rows[role]);
    });
  }
  function assertLeft(role: string, status: string, result: unknown) {
    const [saved, refusedShort] = result as [Record<string, unknown>, unknown];
    const staff = STAFF.includes(role as keyof typeof USERS);
    const edited = staff && (status === 'draft' || status === 'submitted');
    const cancelled = staff && status !== 'cancelled';
    assert.equal(saved.subject, edited ? 'נושא חדש' : 'בקשה קיימת', `${role} subject`);
    assert.equal(saved.status, cancelled ? 'cancelled' : status, `${role} status`);
    assert.equal(saved.cancel_note, cancelled ? 'לא נחוץ עוד' : null, `${role} note`);
    const blind = ['otherViewer', 'pending', 'blocked'].includes(role);
    const shortNote = status === 'cancelled' ? closed : 'invalid:too_short';
    assert.equal(refusedShort, blind ? '404' : shortNote, `${role} short note`);
  }

  it('answers an unknown request with 404 for every role', async () => {
    const missing = '50000000-0000-0000-0000-000000000099';
    const actual = await outcomes(
      async (user) => (await call(user, 'cancel', { request: missing, note: 'לא נחוץ' })).outcome,
    );
    assert.deepEqual(actual, only(ROLES, '404', ''));
  });
});
