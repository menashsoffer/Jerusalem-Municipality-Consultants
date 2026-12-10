import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import { SUPPLIER, USERS } from '../../tests/access-fixture.ts';
import {
  OTHER_SUPPLIER,
  PEOPLE,
  RETIRED_SUPPLIER,
  SUPPLIER_DOCUMENT_FIXTURE,
} from '../../tests/supplier-account-fixture.ts';
import { parity, recorded } from './api-parity-support.ts';
import { harness, type Harness } from './api-support.ts';
import { replayDay, steadyIds } from './golden-support.ts';

const newId = steadyIds('4c000000');
replayDay('api-portal-identity');

// portal_me, portal_find_supplier, portal_request_link and portal_accept_invite against the
// /api/portal routes, for every role and two suppliers. Deleted with the old functions after
// the site switch.

const MISSING = '41000000-0000-0000-0000-0000000000ff';
const MATCHING = 'office@example.co.il';
const ROLES = { ...USERS, supplier: PEOPLE.owner, otherSupplier: PEOPLE.otherOwner };

const TABLES = [
  `select supplier_id, role, status, method, decided_by, decided_at is not null as decided,
    proof_path from public.supplier_accounts`,
  `select supplier_id, email, role, accepted_at is not null as accepted
    from public.supplier_invites`,
];

describe('portal identity routes answer as the SQL functions did', () => {
  let h: Harness;
  let p: ReturnType<typeof recorded>;
  before(async () => {
    h = await harness(SUPPLIER_DOCUMENT_FIXTURE);
    p = recorded('api-portal-identity', parity(h, TABLES, '/portal'));
    await h.pg.query(
      "insert into public.supplier_identifiers (supplier_id, scheme, value) values ($1, 'company', '512345679')",
      [OTHER_SUPPLIER],
    );
  });
  after(async () => {
    await h.close();
  });

  async function person(profile = true) {
    const id = newId();
    await h.pg.query('insert into auth.users (id) values ($1)', [id]);
    if (profile) {
      await h.pg.query(
        "insert into public.portal_people (user_id, first_name, last_name) values ($1, 'x', 'y')",
        [id],
      );
    }
    return id;
  }
  /** The link answer without its new id. */
  const status = (answer: unknown) =>
    typeof answer === 'object' && answer !== null && 'status' in answer ? answer.status : answer;

  it('says who the caller is, the same for every role', async () => {
    for (const [role, user] of Object.entries(ROLES)) {
      const before = await p.old(user, 'select public.portal_me() as v', []);
      const after = await p.route(user, '/me');
      assert.deepEqual(after, before, role);
    }
  });

  it('shows each supplier only its own link and the invites to its own email', async () => {
    const invitee = await person();
    const email = `${invitee}@example.test`;
    await h.pg.query('insert into public.supplier_invites (supplier_id, email) values ($1, $2)', [
      OTHER_SUPPLIER,
      email,
    ]);
    const mine = (await p.route(PEOPLE.owner, '/me')).answer as {
      accounts: { supplier_id: string }[];
    };
    const theirs = (await p.route(PEOPLE.otherOwner, '/me')).answer as {
      accounts: { supplier_id: string }[];
    };
    const invited = (await p.route(invitee, '/me')).answer as { invites: unknown[] };
    assert.deepEqual(
      mine.accounts.map((a) => a.supplier_id),
      [SUPPLIER],
    );
    assert.deepEqual(
      theirs.accounts.map((a) => a.supplier_id),
      [OTHER_SUPPLIER],
    );
    assert.equal(invited.invites.length, 1);
    assert.equal(
      ((await p.route(PEOPLE.owner, '/me')).answer as { invites: unknown[] }).invites.length,
      0,
    );
  });

  it('refuses a missing token, an anonymous session and a token without an email', async () => {
    assert.equal((await h.request('/portal/me')).status, 401);
    for (const claims of [{ is_anonymous: true }, { email: null }]) {
      const token = await h.token(PEOPLE.owner, claims);
      const response = await h.request('/portal/me', token);
      assert.equal(response.status, 403, JSON.stringify(claims));
      assert.equal(
        ((await response.json()) as { message: string }).message,
        'reason:sign_in_required',
      );
    }
  });

  it('finds a supplier by number the same way', async () => {
    const cases = [
      ['company', '512345678'],
      ['nonprofit', '512345678'],
      ['company', '512345679'],
      ['company', '12345'],
      ['personal_id', '012345678'],
      ['company', '510000004'],
    ];
    for (const [role, user] of Object.entries(ROLES)) {
      for (const [scheme, value] of cases) {
        const sql = 'select public.portal_find_supplier($1, $2) as v';
        const before = await p.old(user, sql, [scheme, value]);
        const after = await p.route(user, '/find-supplier', { scheme, value });
        assert.deepEqual(after, before, `${role}: ${String(scheme)} ${String(value)}`);
      }
    }
  });

  it('answers too many lookups the way the old function did', async () => {
    const user = await person();
    const body = { scheme: 'company', value: '512345679' };
    for (let i = 0; i < 10; i++) await p.route(user, '/find-supplier', body);
    const after = await p.route(user, '/find-supplier', body);
    assert.equal(after.answer, 'reason:too_many_attempts');
    const response = await h.request('/portal/find-supplier', await h.token(user), {
      method: 'POST',
      body: JSON.stringify(body),
    });
    assert.equal(response.status, 429);
  });

  it('requests a link the same way', async () => {
    const proof = (user: string) => `link-proofs/${user}/proof.pdf`;
    const cases: [string, (u: string) => string, string | null, boolean, string | undefined][] = [
      ['email match', () => SUPPLIER, null, true, MATCHING],
      ['no match, no proof', () => SUPPLIER, null, true, undefined],
      ['proof of its own', () => SUPPLIER, 'own', true, undefined],
      ['proof of another', () => SUPPLIER, `link-proofs/${MISSING}/x.pdf`, true, undefined],
      ['inactive supplier', () => RETIRED_SUPPLIER, null, true, 'closed@example.co.il'],
      ['unknown supplier', () => MISSING, null, true, undefined],
      ['no person', () => SUPPLIER, null, false, MATCHING],
    ];
    for (const [name, supplier, path, profile, email] of cases) {
      const user = await person(profile);
      const proofPath = path === 'own' ? proof(user) : path;
      if (path === 'own' || path?.startsWith('link-proofs/')) {
        await h.pg.query(
          "insert into storage.objects (bucket_id, name) values ('supplier-documents', $1) on conflict do nothing",
          [proofPath],
        );
      }
      const request = { supplier_id: supplier(user), proof_path: proofPath };
      const before = await p.old(
        user,
        'select public.portal_request_link($1::jsonb) as v',
        [JSON.stringify(request)],
        email ?? `${user}@example.test`,
      );
      const after = await p.route(user, '/link-request', request, email ? { email } : {});
      assert.deepEqual(
        { ...after, answer: status(after.answer) },
        { ...before, answer: status(before.answer) },
        name,
      );
    }
  });

  it('refuses a repeat request and a malformed supplier like the old function', async () => {
    const user = await person();
    const request = { supplier_id: SUPPLIER, proof_path: null };
    const claims = { email: MATCHING };
    await p.route(user, '/link-request', request, claims);
    const before = await p.old(
      user,
      'select public.portal_request_link($1::jsonb) as v',
      [JSON.stringify(request)],
      MATCHING,
    );
    assert.equal(before.answer, 'reason:already_linked');
    assert.equal((await p.route(user, '/link-request', request, claims)).answer, before.answer);
    const bad = { supplier_id: 'not-a-uuid' };
    const old = await p.old(user, 'select public.portal_request_link($1::jsonb) as v', [
      JSON.stringify(bad),
    ]);
    assert.equal((await p.route(user, '/link-request', bad)).answer, old.answer);
  });

  it('accepts an invite the same way', async () => {
    const invitee = await person();
    const email = `${invitee}@example.test`;
    const { rows } = await h.pg.query<{ id: string }>(
      `insert into public.supplier_invites (supplier_id, email, role)
       values ($1, $2, 'member') returning id`,
      [OTHER_SUPPLIER, email],
    );
    const { rows: expired } = await h.pg.query<{ id: string }>(
      `insert into public.supplier_invites (supplier_id, email, expires_at)
       values ($1, $2, now() - interval '1 day') returning id`,
      [SUPPLIER, email],
    );
    const cases: [string, string, string][] = [
      ['own', invitee, rows[0]?.id ?? ''],
      ['expired', invitee, expired[0]?.id ?? ''],
      ['another email', PEOPLE.owner, rows[0]?.id ?? ''],
      ['missing', invitee, MISSING],
    ];
    for (const [name, user, invite] of cases) {
      const sql = 'select public.portal_accept_invite($1::uuid) as v';
      const before = await p.old(user, sql, [invite]);
      const after = await p.route(user, '/invites/accept', { invite_id: invite });
      assert.deepEqual(
        { ...after, answer: status(after.answer) },
        { ...before, answer: status(before.answer) },
        name,
      );
    }
    const used = await p.route(invitee, '/invites/accept', { invite_id: rows[0]?.id });
    assert.equal(used.answer, 'reason:invite_unavailable');
  });
});
