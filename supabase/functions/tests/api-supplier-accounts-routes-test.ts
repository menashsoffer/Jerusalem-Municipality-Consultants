import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { SUPPLIER, USERS } from '../../tests/access-fixture.ts';
import { SUPPLIER_DOCUMENT_FIXTURE } from '../../tests/supplier-account-fixture.ts';
import { harness, type Harness } from './api-support.ts';

// What the supplier-accounts routes check before any SQL: a token, and the shape of the body.

const ID = '41000000-0000-0000-0000-0000000000ff';
const POSTS: [string, unknown][] = [
  ['/invite', { supplier: 'nope', email: 'a@b.co' }],
  ['/invite', { supplier: SUPPLIER }],
  ['/invite', { supplier: SUPPLIER, email: 'a@b.co', role: 'owner' }],
  ['/decide', { account: 'nope', approve: true }],
  ['/decide', { account: ID, approve: 'yes' }],
  ['/decide', { account: ID, approve: true, extra: 1 }],
  ['/revoke', { account: ID, note: 5 }],
  ['/revoke', {}],
  ['/area', { supplier: 'nope' }],
  ['/documents/decide', { document: ID, approve: true, correctedUntil: 5 }],
  ['/documents/decide', { approve: true }],
];

describe('supplier account routes', () => {
  let h: Harness;
  before(async () => {
    h = await harness(SUPPLIER_DOCUMENT_FIXTURE);
  });
  after(async () => {
    await h.close();
  });

  it('refuses a request without a token', async () => {
    for (const path of ['/link-queue', '/documents/queue']) {
      assert.equal((await h.request(`/supplier-accounts${path}`)).status, 401);
    }
    const init = { method: 'POST', body: JSON.stringify({ supplier: SUPPLIER }) };
    assert.equal((await h.request('/supplier-accounts/area', undefined, init)).status, 401);
  });

  it('answers 400 for a bad body or an unknown field', async () => {
    const token = await h.token(USERS.admin);
    for (const [path, body] of POSTS) {
      const init = { method: 'POST', body: JSON.stringify(body) };
      const response = await h.request(`/supplier-accounts${path}`, token, init);
      assert.equal(response.status, 400, `${path} ${JSON.stringify(body)}`);
    }
    const notJson = { method: 'POST', body: '{' };
    assert.equal((await h.request('/supplier-accounts/revoke', token, notJson)).status, 400);
  });

  it('answers an invite with its id and the queues with a list', async () => {
    const editor = await h.token(USERS.editor);
    const invite = await h.request('/supplier-accounts/invite', editor, {
      method: 'POST',
      body: JSON.stringify({ supplier: SUPPLIER, email: 'office@example.co.il' }),
    });
    assert.equal(invite.status, 200);
    assert.match(((await invite.json()) as { invite_id: string }).invite_id, /^[0-9a-f-]{36}$/u);
    const admin = await h.token(USERS.admin);
    for (const path of ['/link-queue', '/documents/queue']) {
      const queue = await h.request(`/supplier-accounts${path}`, admin);
      assert.equal(queue.status, 200);
      assert.ok(Array.isArray(await queue.json()));
    }
  });
});
