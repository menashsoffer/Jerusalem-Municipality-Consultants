import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { SUPPLIER, USERS } from '../../tests/access-fixture.ts';
import { PEOPLE, SUPPLIER_ACCOUNT_FIXTURE } from '../../tests/supplier-account-fixture.ts';
import { harness, type Harness } from './api-support.ts';

// POST /api/portal/changes/cancel: a supplier cancels its own waiting proposal (moved from
// cancel_supplier_change). Same answers as the old function: 204, or 404 already_decided.

const MISSING = '41000000-0000-0000-0000-0000000000ff';

describe('portal change cancel route', () => {
  let h: Harness;
  before(async () => {
    h = await harness(SUPPLIER_ACCOUNT_FIXTURE);
  });
  after(async () => {
    await h.close();
  });

  const post = async (path: string, body: unknown, user: string = PEOPLE.owner) =>
    h.request(`/portal${path}`, await h.token(user), {
      method: 'POST',
      body: JSON.stringify(body),
    });
  const statusOf = async (id: string) =>
    (
      await h.pg.query<{ status: string }>(
        'select status from public.supplier_change_requests where id = $1',
        [id],
      )
    ).rows[0]?.status;

  /** A fresh waiting proposal of the owner, made through the propose route. */
  async function proposal(): Promise<string> {
    await h.pg.query(
      `update public.supplier_change_requests set status = 'cancelled' where status = 'pending'`,
    );
    const body = { supplier_id: SUPPLIER, kind: 'rename', value: 'שם חדש', reason: 'מיזוג חברות' };
    const response = await post('/changes/propose', body);
    assert.equal(response.status, 200);
    return ((await response.json()) as { request_id: string }).request_id;
  }

  it('refuses a malformed body and a missing token', async () => {
    assert.equal((await post('/changes/cancel', { request_id: 'x' })).status, 400);
    assert.equal((await post('/changes/cancel', { request_id: MISSING, extra: 1 })).status, 400);
    const bare = await h.request('/portal/changes/cancel', undefined, {
      method: 'POST',
      body: JSON.stringify({ request_id: MISSING }),
    });
    assert.equal(bare.status, 401);
  });

  it('cancels the owner own waiting proposal, then answers already_decided', async () => {
    const id = await proposal();
    assert.equal((await post('/changes/cancel', { request_id: id })).status, 204);
    assert.equal(await statusOf(id), 'cancelled');
    const again = await post('/changes/cancel', { request_id: id });
    assert.equal(again.status, 404);
    assert.match(await again.text(), /reason:already_decided/u);
  });

  it('refuses another supplier and staff with 404, leaving the proposal waiting', async () => {
    const id = await proposal();
    for (const user of [PEOPLE.otherOwner, USERS.admin, USERS.editor]) {
      const response = await post('/changes/cancel', { request_id: id }, user);
      assert.equal(response.status, 404, user);
    }
    assert.equal(await statusOf(id), 'pending');
    assert.equal((await post('/changes/cancel', { request_id: MISSING })).status, 404);
  });
});
