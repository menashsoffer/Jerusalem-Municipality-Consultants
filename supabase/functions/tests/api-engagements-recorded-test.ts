import { after, before, describe, it } from 'node:test';

import { UNIT_1, UNIT_2, USERS } from '../../tests/access-fixture.ts';
import { harness, type Harness } from './api-support.ts';
import { golden } from './golden-support.ts';

const g = golden('api-engagements');

// The engagement routes for every role, checked against the answers the old create, update
// and cancel SQL functions gave in the same state (golden-support.ts).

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

describe('engagement routes answer as the SQL functions did', () => {
  let h: Harness;
  before(async () => {
    h = await harness();
  });
  after(async () => {
    await h.close();
  });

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
    it(`creates as before for every role: ${name}`, async () => {
      for (const [role, user] of users) {
        const after = await now(user, 'create', { unitId: draft.unit_id, ...camel(draft) });
        g.check(`create ${name}: ${role}`, JSON.stringify([after.outcome, await row(after.id)]));
      }
    });
  }

  for (const status of ['draft', 'submitted', 'approved', 'cancelled']) {
    it(`edits and cancels as before for every role: ${status} request`, async () => {
      for (const [role, user] of users) {
        const request = await seeded(status);
        const edit = { ...DRAFT, subject: 'נושא חדש' };
        const edited = await now(user, 'update', { request, ...camel(edit) });
        g.check(`${status} edit: ${role}`, edited.outcome);
        for (const note of ['א', ' לא נחוץ עוד ']) {
          const cancelled = await now(user, 'cancel', { request, note });
          g.check(`${status} cancel "${note}": ${role}`, cancelled.outcome);
        }
        g.check(`${status} row: ${role}`, JSON.stringify(await row(request)));
      }
    });
  }

  it('answers an unknown request as before', async () => {
    const missing = '50000000-0000-0000-0000-000000000099';
    const after = await now(USERS.editor, 'cancel', { request: missing, note: 'לא נחוץ' });
    g.check('unknown request', after.outcome);
  });
});
