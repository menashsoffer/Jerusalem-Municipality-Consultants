import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { SUPPLIER, UNIT_1, USERS } from '../../tests/access-fixture.ts';
import {
  OTHER_SUPPLIER,
  PEOPLE,
  SUPPLIER_ACCOUNT_FIXTURE,
} from '../../tests/supplier-account-fixture.ts';
import { parity, recorded } from './api-parity-support.ts';
import { harness, type Harness } from './api-support.ts';
import { replayDay, steadyIds } from './golden-support.ts';

const newId = steadyIds('4b000000');
replayDay('api-portal-approaches');

// portal_approaches against POST /api/portal/approaches, for every role and two suppliers.
// Deleted with the old function after the site switch.

const ROLES = { ...USERS, supplier: PEOPLE.owner, otherSupplier: PEOPLE.otherOwner };

describe('portal approaches route matches the SQL function', () => {
  let h: Harness;
  let p: ReturnType<typeof recorded>;
  before(async () => {
    h = await harness(SUPPLIER_ACCOUNT_FIXTURE);
    p = recorded('api-portal-approaches', parity(h, [], '/portal/approaches'));
    await seed();
  });
  after(async () => {
    await h.close();
  });

  async function approach(
    supplier: string,
    status: string,
    when: { offset: number; offer: boolean },
  ) {
    const { offset, offer } = when;
    const request = newId();
    await h.pg.query(
      `insert into public.engagement_requests (id, unit_id, subject, subject_key,
         estimated_value, value_includes_vat) values ($1, $2, $3, 'consulting', 1000, true)`,
      [request, UNIT_1, `בקשה ${status}`],
    );
    const { rows } = await h.pg.query<{ id: string }>(
      `insert into public.supplier_approaches (request_id, supplier_id, approached_on, channel,
         respond_by) values ($1, $2, current_date - 10, 'portal', current_date + $3::int)
         returning id`,
      [request, supplier, offset],
    );
    const id = rows[0]?.id ?? '';
    if (offer) {
      await h.pg.query(
        `insert into public.approach_responses (approach_id, answer, offer_amount,
           offer_includes_vat, note, source) values ($1, 'offer', 777.25, true, 'x', 'portal')`,
        [id],
      );
    }
    if (status !== 'draft') {
      await h.pg.query('update public.engagement_requests set status = $2 where id = $1', [
        request,
        status,
      ]);
    }
    return { request, id };
  }

  async function seed() {
    await approach(SUPPLIER, 'draft', { offset: 5, offer: true });
    await approach(SUPPLIER, 'cancelled', { offset: -2, offer: false });
    const won = await approach(SUPPLIER, 'draft', { offset: -3, offer: true });
    await approach(SUPPLIER, 'draft', { offset: 9, offer: false });
    await approach(OTHER_SUPPLIER, 'draft', { offset: 4, offer: true });
    // No deadline: excluded from the list.
    const none = await approach(SUPPLIER, 'draft', { offset: 1, offer: false });
    await h.pg.query('update public.supplier_approaches set respond_by = null where id = $1', [
      none.id,
    ]);
    await h.pg.query(
      `update public.engagement_requests set status = 'awarded', awarded_approach_id = $2
       where id = $1`,
      [won.request, won.id],
    );
  }

  it('answers the same for every role and two suppliers', async () => {
    for (const [role, user] of Object.entries(ROLES)) {
      for (const supplier of [SUPPLIER, OTHER_SUPPLIER]) {
        const before = await p.old(user, 'select public.portal_approaches($1) as v', [supplier]);
        const after = await p.route(user, '', { supplier_id: supplier });
        assert.deepEqual(after, before, `${role} ${supplier}`);
      }
    }
  });

  it('gives a supplier its own rows only, with result states and no sealed amount for staff', async () => {
    const mine = (await p.route(PEOPLE.owner, '', { supplier_id: SUPPLIER })).answer as {
      result: string | null;
      cancelled: boolean;
    }[];
    assert.equal(mine.length, 4);
    assert.equal(
      mine.some((a) => a.result === 'selected'),
      true,
    );
    assert.equal(
      mine.some((a) => a.cancelled),
      true,
    );
    const theirs = (await p.route(PEOPLE.otherOwner, '', { supplier_id: OTHER_SUPPLIER }))
      .answer as unknown[];
    assert.equal(theirs.length, 1);
    assert.equal(
      (await p.route(PEOPLE.owner, '', { supplier_id: OTHER_SUPPLIER })).answer,
      'reason:supplier_unavailable',
    );
    for (const staff of [USERS.admin, USERS.editor, USERS.manager, USERS.viewer]) {
      const refused = await p.route(staff, '', { supplier_id: SUPPLIER });
      assert.equal(refused.answer, 'reason:supplier_unavailable');
      assert.equal(JSON.stringify(refused).includes('777'), false);
    }
  });

  it('refuses extra fields, a non-UUID supplier and a missing token', async () => {
    const token = await h.token(PEOPLE.owner);
    const post = (body: unknown) =>
      h.request('/portal/approaches', token, { method: 'POST', body: JSON.stringify(body) });
    assert.equal((await post({ supplier_id: SUPPLIER, extra: 1 })).status, 400);
    assert.equal((await post({ supplier_id: 'x' })).status, 400);
    const bare = await h.request('/portal/approaches', undefined, {
      method: 'POST',
      body: JSON.stringify({ supplier_id: SUPPLIER }),
    });
    assert.equal(bare.status, 401);
  });
});
