import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { UNIT_1, UNIT_2, USERS } from '../../tests/access-fixture.ts';
import { harness, routeOutcome, type Harness } from './api-support.ts';

// The request rules that supabase/tests checked through the old create, update and cancel
// SQL functions (engagement-request-edit-test.ts, engagement-shortlist-test.ts and
// validation-rules-test.ts), now checked through the routes that replaced them (#455).

const DRAFT = {
  unitId: UNIT_1,
  subject: 'ייעוץ ארגוני',
  estimatedValue: 120000,
  valueIncludesVat: false,
  requestedExemption: null,
};
const EDITED = {
  subject: 'ייעוץ ארגוני מעודכן',
  estimatedValue: 90000,
  valueIncludesVat: true,
  requestedExemption: '3(8)',
};

describe('engagement request rules through the routes', () => {
  let h: Harness;
  let request = '';
  before(async () => {
    h = await harness();
    request = await created(USERS.editor);
  });
  after(async () => {
    await h.close();
  });

  async function created(user: string, unit = UNIT_1) {
    const init = { method: 'POST', body: JSON.stringify({ ...DRAFT, unitId: unit }) };
    const response = await h.request('/engagements/create', await h.token(user), init);
    if (response.status !== 201) return String(response.status);
    return ((await response.json()) as { id: string }).id;
  }
  const create = (user: string, draft: object) =>
    routeOutcome(h, user, { path: '/engagements/create', body: { ...DRAFT, ...draft } });
  const edit = (user: string, draft: object = EDITED) =>
    routeOutcome(h, user, { path: '/engagements/update', body: { request, ...draft } });
  const cancel = (user: string, note: string | null) =>
    routeOutcome(h, user, { path: '/engagements/cancel', body: { request, note } });
  const row = async () =>
    (
      await h.pg.query<Record<string, unknown>>(
        `select subject, estimated_value::float as value, value_includes_vat,
          requested_exemption, status, cancel_note from public.engagement_requests where id = $1`,
        [request],
      )
    ).rows[0];

  it('refuses a junk subject or a zero estimate for an engagement request', async () => {
    assert.equal(await create(USERS.admin, { subject: '1234' }), 'invalid:needs_letters');
    assert.equal(await create(USERS.admin, { estimatedValue: 0 }), 'invalid:bad_amount');
    assert.equal(await create(USERS.admin, {}), 'ok');
  });

  it('lets only an editor or manager of the unit save the request', async () => {
    for (const user of [USERS.viewer, USERS.auditor]) {
      assert.equal(await created(user), '403');
    }
    assert.equal(await created(USERS.editor, UNIT_2), '403');
    assert.match(await created(USERS.manager), /^[0-9a-f-]{36}$/u);
  });

  it('lets an editor of the unit change the details', async () => {
    assert.equal(await edit(USERS.editor), 'ok');
    assert.deepEqual(await row(), {
      subject: EDITED.subject,
      value: 90000,
      value_includes_vat: true,
      requested_exemption: '3(8)',
      status: 'draft',
      cancel_note: null,
    });
  });

  it('refuses viewers, other units and broken details', async () => {
    assert.equal(await edit(USERS.viewer), '42501');
    assert.equal(await edit(USERS.auditor), '42501');
    assert.equal(await edit(USERS.otherViewer), 'P0002');
    assert.equal(await edit(USERS.editor, { ...EDITED, subject: '12' }), 'invalid:too_short');
    assert.equal(
      await edit(USERS.editor, { ...EDITED, requestedExemption: '9' }),
      'invalid:bad_exemption',
    );
    assert.equal((await row())?.subject, EDITED.subject);
  });

  it('cancels only with a reason and only by an editor or manager', async () => {
    // The route takes the note as a string, so a missing one fails the shape check.
    assert.equal(await cancel(USERS.editor, null), 'invalid:input');
    assert.equal(await cancel(USERS.editor, '  '), 'invalid:required');
    assert.equal(await cancel(USERS.viewer, 'לא רלוונטי'), '42501');
    assert.equal(await cancel(USERS.manager, 'הצורך בוטל'), 'ok');
    const cancelled = await row();
    assert.equal(cancelled?.status, 'cancelled');
    assert.equal(cancelled.cancel_note, 'הצורך בוטל');
  });

  it('keeps a cancelled request closed', async () => {
    assert.equal(await edit(USERS.editor), 'invalid:request_closed');
    assert.equal(await cancel(USERS.editor, 'שוב'), 'invalid:request_closed');
  });

  it('lets a manager cancel an approved request but not edit it', async () => {
    await h.pg.query(`update public.engagement_requests set status = 'approved' where id = $1`, [
      request,
    ]);
    assert.equal(await edit(USERS.manager), 'invalid:request_closed');
    assert.equal(await cancel(USERS.editor, 'החוזה לא נחתם'), 'ok');
  });
});
