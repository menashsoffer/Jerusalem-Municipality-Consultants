import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { UNIT_1, UNIT_2, USERS } from '../../tests/access-fixture.ts';
import { harness, type Harness } from './api-support.ts';

const DRAFT = {
  unitId: UNIT_1,
  subject: '  ייעוץ ארגוני  ',
  estimatedValue: 120000,
  valueIncludesVat: false,
  requestedExemption: '',
};

describe('api /engagements', () => {
  let h: Harness;
  before(async () => {
    h = await harness();
  });
  after(async () => {
    await h.close();
  });

  async function post(path: string, user: string | null, body: unknown) {
    const token = user === null ? undefined : await h.token(user);
    const init = { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) };
    return h.request(`/engagements/${path}`, token, init);
  }
  async function message(response: Response) {
    return ((await response.json()) as { message: string }).message;
  }
  async function created(user = USERS.editor, draft: object = DRAFT) {
    const response = await post('create', user, draft);
    assert.equal(response.status, 201);
    return ((await response.json()) as { id: string }).id;
  }
  async function row(id: string) {
    const result = await h.pg.query<Record<string, unknown>>(
      `select unit_id, subject, estimated_value::float as value, value_includes_vat,
        requested_exemption, status, cancel_note from public.engagement_requests where id = $1`,
      [id],
    );
    return result.rows[0];
  }

  it('saves a draft for an editor of the unit, trimmed, with no exemption', async () => {
    const id = await created();
    assert.deepEqual(await row(id), {
      unit_id: UNIT_1,
      subject: 'ייעוץ ארגוני',
      value: 120000,
      value_includes_vat: false,
      requested_exemption: null,
      status: 'draft',
      cancel_note: null,
    });
  });

  it('refuses another unit, a viewer and a signed-out caller', async () => {
    assert.equal((await post('create', USERS.editor, { ...DRAFT, unitId: UNIT_2 })).status, 403);
    assert.equal((await post('create', USERS.viewer, DRAFT)).status, 403);
    assert.equal((await post('create', null, DRAFT)).status, 401);
  });

  it('answers the database content rules with their keys', async () => {
    const short = await post('create', USERS.editor, { ...DRAFT, subject: 'א' });
    assert.equal(await message(short), 'invalid:too_short');
    const zero = await post('create', USERS.editor, { ...DRAFT, estimatedValue: 0 });
    assert.equal(await message(zero), 'invalid:bad_amount');
    const exemption = await post('create', USERS.editor, { ...DRAFT, requestedExemption: 'x' });
    assert.equal(await message(exemption), 'invalid:bad_exemption');
  });

  it('refuses input that is not the expected shape', async () => {
    for (const body of ['not json', { ...DRAFT, status: 'approved' }, { ...DRAFT, unitId: 'x' }]) {
      const response = await post('create', USERS.editor, body);
      assert.equal(response.status, 400);
      assert.equal(await message(response), 'invalid:input');
    }
  });

  it('edits an open request and refuses a closed or unknown one', async () => {
    const id = await created();
    const change = { ...DRAFT, request: id, subject: 'ייעוץ מעודכן', requestedExemption: '3(8)' };
    delete (change as Partial<typeof change>).unitId;
    assert.equal((await post('update', USERS.editor, change)).status, 204);
    assert.equal((await row(id))?.requested_exemption, '3(8)');
    assert.equal((await post('update', USERS.viewer, change)).status, 403);
    await h.pg.query(`update public.engagement_requests set status = 'approved' where id = $1`, [
      id,
    ]);
    assert.equal(
      await message(await post('update', USERS.editor, change)),
      'invalid:request_closed',
    );
    const unknown = { ...change, request: '50000000-0000-0000-0000-000000000099' };
    assert.equal((await post('update', USERS.editor, unknown)).status, 404);
  });

  it('cancels with a note, which must say something', async () => {
    const id = await created();
    const short = await post('cancel', USERS.editor, { request: id, note: ' א ' });
    assert.equal(await message(short), 'invalid:too_short');
    assert.equal(
      (await post('cancel', USERS.viewer, { request: id, note: 'לא רלוונטי' })).status,
      403,
    );
    const done = await post('cancel', USERS.editor, { request: id, note: ' לא רלוונטי ' });
    assert.equal(done.status, 204);
    assert.deepEqual(
      [(await row(id))?.status, (await row(id))?.cancel_note],
      ['cancelled', 'לא רלוונטי'],
    );
    const again = await post('cancel', USERS.editor, { request: id, note: 'שוב' });
    assert.equal(await message(again), 'invalid:request_closed');
  });
});
