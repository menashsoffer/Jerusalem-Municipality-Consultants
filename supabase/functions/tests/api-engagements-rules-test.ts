import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { UNIT_1, UNIT_2, USERS } from '../../tests/access-fixture.ts';
import { harness, type Harness } from './api-support.ts';

// The /engagements rules, one route case for each case the SQL tests used to run against
// the old create, update and cancel functions of engagement requests.

const DRAFT = {
  unitId: UNIT_1,
  subject: 'ייעוץ ארגוני',
  estimatedValue: 100000,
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
  });
  after(async () => {
    await h.close();
  });

  async function post(path: string, user: string, body: unknown) {
    const init = { method: 'POST', body: JSON.stringify(body) };
    const response = await h.request(`/engagements/${path}`, await h.token(user), init);
    const text = await response.text();
    const json = text ? (JSON.parse(text) as { id?: string; message?: string }) : {};
    return { status: response.status, message: json.message, id: json.id };
  }
  const edit = (user: string, draft: object = EDITED) =>
    post('update', user, { request, ...draft });
  const cancel = (user: string, note: string | null) => post('cancel', user, { request, note });
  async function row() {
    const result = await h.pg.query<Record<string, unknown>>(
      `select subject, estimated_value::float as value, value_includes_vat,
        requested_exemption, status, cancel_note from public.engagement_requests where id = $1`,
      [request],
    );
    return result.rows[0];
  }

  it('refuses a junk subject or a zero estimate and accepts a good draft', async () => {
    const junk = await post('create', USERS.admin, { ...DRAFT, subject: '1234' });
    assert.deepEqual([junk.status, junk.message], [400, 'invalid:needs_letters']);
    const zero = await post('create', USERS.admin, { ...DRAFT, estimatedValue: 0 });
    assert.deepEqual([zero.status, zero.message], [400, 'invalid:bad_amount']);
    const before = await h.pg.query('select 1 from public.engagement_requests');
    assert.equal(before.rows.length, 0, 'the refused drafts saved nothing');
    const good = await post('create', USERS.admin, DRAFT);
    assert.equal(good.status, 201);
    assert.match(good.id ?? '', /^[0-9a-f-]{36}$/u);
  });

  it('lets only an editor or manager of the unit save the request', async () => {
    for (const user of [USERS.viewer, USERS.auditor]) {
      assert.equal((await post('create', user, DRAFT)).status, 403);
    }
    assert.equal((await post('create', USERS.editor, { ...DRAFT, unitId: UNIT_2 })).status, 403);
    const saved = await post('create', USERS.manager, DRAFT);
    assert.equal(saved.status, 201);
    assert.match(saved.id ?? '', /^[0-9a-f-]{36}$/u);
    request = (await post('create', USERS.editor, { ...DRAFT, requestedExemption: null })).id ?? '';
  });

  it('lets an editor of the unit change the details', async () => {
    assert.equal((await edit(USERS.editor)).status, 204);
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
    assert.equal((await edit(USERS.viewer)).status, 403);
    assert.equal((await edit(USERS.auditor)).status, 403);
    assert.equal((await edit(USERS.otherViewer)).status, 404);
    const short = await edit(USERS.editor, { ...EDITED, subject: '12' });
    assert.deepEqual([short.status, short.message], [400, 'invalid:too_short']);
    const exemption = await edit(USERS.editor, { ...EDITED, requestedExemption: '9' });
    assert.deepEqual([exemption.status, exemption.message], [400, 'invalid:bad_exemption']);
    assert.equal((await row())?.subject, EDITED.subject);
  });

  it('cancels only with a reason and only by an editor or manager', async () => {
    assert.equal((await cancel(USERS.editor, null)).status, 400);
    const blank = await cancel(USERS.editor, '  ');
    assert.deepEqual([blank.status, blank.message], [400, 'invalid:required']);
    assert.equal((await cancel(USERS.viewer, 'לא רלוונטי')).status, 403);
    assert.equal((await cancel(USERS.manager, 'הצורך בוטל')).status, 204);
    const cancelled = await row();
    assert.equal(cancelled?.status, 'cancelled');
    assert.equal(cancelled.cancel_note, 'הצורך בוטל');
  });

  it('keeps a cancelled request closed', async () => {
    const closed = 'invalid:request_closed';
    assert.equal((await edit(USERS.editor)).message, closed);
    assert.equal((await cancel(USERS.editor, 'שוב')).message, closed);
  });

  it('lets a manager cancel an approved request but not edit it', async () => {
    await h.pg.query(`update public.engagement_requests set status = 'approved' where id = $1`, [
      request,
    ]);
    assert.equal((await edit(USERS.manager)).message, 'invalid:request_closed');
    assert.equal((await cancel(USERS.editor, 'החוזה לא נחתם')).status, 204);
  });
});
