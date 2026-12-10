// Supplier identity written and read as the signed-in user, as the api function does (#407):
// the insert trigger, column grant and policy on supplier_accounts carry the rules of
// portal_request_link, and the new definer helpers check their caller themselves.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { SUPPLIER, USERS } from './access-fixture.ts';
import { as, migratedDatabase } from './pglite.ts';
import { OTHER_SUPPLIER, PEOPLE, SUPPLIER_ACCOUNT_FIXTURE } from './supplier-account-fixture.ts';

const DENIED = { code: '42501' };
const INSERT = 'insert into public.supplier_accounts (supplier_id, proof_path) values ($1, $2)';

describe('supplier identity as the user', () => {
  let db: PGlite;
  const run = <T>(user: string | null, sql: string, params: unknown[] = []) =>
    as(db, user, () => db.query<T>(sql, params));
  const accountsOf = async (user: string) =>
    (
      await db.query<{ supplier_id: string; status: string; method: string; user_id: string }>(
        'select supplier_id, status, method, user_id from public.supplier_accounts where user_id = $1',
        [user],
      )
    ).rows;

  /** A person with a profile, and optionally an email the supplier already has. */
  async function person(options: { profile?: boolean; emailOf?: string } = {}) {
    const id = randomUUID();
    await db.query('insert into auth.users (id) values ($1)', [id]);
    if (options.profile !== false) {
      await db.query(
        "insert into public.portal_people (user_id, first_name, last_name) values ($1, 'x', 'y')",
        [id],
      );
    }
    if (options.emailOf) {
      await db.query(
        "insert into public.supplier_contacts (supplier_id, kind, value) values ($1, 'email', $2)",
        [options.emailOf, `${id}@example.test`],
      );
    }
    return id;
  }
  async function proofFor(user: string) {
    const name = `link-proofs/${user}/proof.pdf`;
    await db.query(
      "insert into storage.objects (bucket_id, name) values ('supplier-documents', $1)",
      [name],
    );
    return name;
  }

  before(async () => {
    db = await migratedDatabase();
    await db.exec(SUPPLIER_ACCOUNT_FIXTURE);
  });
  after(async () => {
    await db.close();
  });

  it('links at once when the sign-in email is one the supplier has', async () => {
    const user = await person({ emailOf: SUPPLIER });
    await run(user, INSERT, [SUPPLIER, null]);
    assert.deepEqual(await accountsOf(user), [
      { supplier_id: SUPPLIER, status: 'active', method: 'email_match', user_id: user },
    ]);
  });

  it('waits for an admin when a proof under the caller own folder is sent', async () => {
    const user = await person();
    await run(user, INSERT, [SUPPLIER, await proofFor(user)]);
    const [row] = await accountsOf(user);
    assert.deepEqual([row?.status, row?.method], ['pending', 'document']);
  });

  it('asks for a proof when there is no match, or the proof is not the caller own', async () => {
    const user = await person();
    const other = await person();
    const wrong = await proofFor(other);
    for (const proof of [null, '  ', 'link-proofs/none.pdf', wrong]) {
      await assert.rejects(run(user, INSERT, [SUPPLIER, proof]), {
        code: '22023',
        message: 'reason:proof_required',
      });
    }
    assert.equal((await accountsOf(user)).length, 0);
  });

  it('refuses an unknown or inactive supplier, no person profile and a repeat', async () => {
    const user = await person();
    await assert.rejects(run(user, INSERT, [randomUUID(), null]), {
      code: 'P0002',
      message: 'reason:supplier_unavailable',
    });
    const stranger = await person({ profile: false, emailOf: SUPPLIER });
    await assert.rejects(run(stranger, INSERT, [SUPPLIER, null]), {
      code: '22023',
      message: 'reason:person_required',
    });
    const linked = await person({ emailOf: SUPPLIER });
    await run(linked, INSERT, [SUPPLIER, null]);
    await assert.rejects(run(linked, INSERT, [SUPPLIER, null]), {
      code: '23505',
      message: 'reason:already_linked',
    });
  });

  it('refuses a direct insert that sets the user, status or method', async () => {
    const user = await person({ emailOf: SUPPLIER });
    const forged: [string, unknown[]][] = [
      [
        'insert into public.supplier_accounts (user_id, supplier_id) values ($1, $2)',
        [PEOPLE.owner, SUPPLIER],
      ],
      [
        "insert into public.supplier_accounts (supplier_id, status) values ($1, 'active')",
        [SUPPLIER],
      ],
      [
        "insert into public.supplier_accounts (supplier_id, method) values ($1, 'invite')",
        [SUPPLIER],
      ],
      ["insert into public.supplier_accounts (supplier_id, role) values ($1, 'owner')", [SUPPLIER]],
    ];
    for (const [sql, params] of forged) {
      await assert.rejects(run(user, sql, params), DENIED);
    }
    assert.equal((await accountsOf(user)).length, 0);
  });

  it('stops after ten lookups in an hour', async () => {
    const user = await person();
    const find = () => run(user, 'select private.portal_find($1, $2)', ['company', '512345679']);
    for (let i = 0; i < 10; i++) await find();
    await assert.rejects(find(), { code: '54000', message: 'reason:too_many_attempts' });
  });

  it('answers who the caller is, and shows each supplier only its own links', async () => {
    const mine = await run<{ v: { accounts: { supplier_id: string }[] } }>(
      PEOPLE.owner,
      'select private.portal_me_read() as v',
    );
    const theirs = await run<{ v: { accounts: { supplier_id: string }[] } }>(
      PEOPLE.otherOwner,
      'select private.portal_me_read() as v',
    );
    assert.deepEqual(
      mine.rows[0]?.v.accounts.map((a) => a.supplier_id),
      [SUPPLIER],
    );
    assert.deepEqual(
      theirs.rows[0]?.v.accounts.map((a) => a.supplier_id),
      [OTHER_SUPPLIER],
    );
  });

  it('shows an invite only to its invitee, and accepts it only for them', async () => {
    const invitee = await person({ emailOf: OTHER_SUPPLIER });
    const { rows } = await db.query<{ id: string }>(
      `insert into public.supplier_invites (supplier_id, email, role)
       values ($1, $2, 'member') returning id`,
      [OTHER_SUPPLIER, `${invitee}@example.test`],
    );
    const invite = rows[0]?.id ?? '';
    const seen = async (user: string) =>
      (await run<{ v: { invites: unknown[] } }>(user, 'select private.portal_me_read() as v'))
        .rows[0]?.v.invites.length;
    assert.equal(await seen(invitee), 1);
    assert.equal(await seen(PEOPLE.owner), 0);
    await assert.rejects(run(PEOPLE.owner, 'select private.portal_accept($1)', [invite]), {
      code: 'P0002',
      message: 'reason:invite_unavailable',
    });
    await run(invitee, 'select private.portal_accept($1)', [invite]);
    assert.deepEqual(
      (await accountsOf(invitee)).map((a) => [a.status, a.method]),
      [['active', 'invite']],
    );
    await assert.rejects(run(invitee, 'select private.portal_accept($1)', [invite]), {
      code: 'P0002',
    });
  });

  it('refuses the new definer helpers to the wrong caller', async () => {
    const calls = [
      'select private.portal_me_read()',
      "select private.portal_find('company', '512345679')",
      'select private.portal_accept(gen_random_uuid())',
      'select * from private.link_request_plan(gen_random_uuid(), null)',
    ];
    for (const sql of calls) {
      await assert.rejects(run(null, sql), DENIED, `anon: ${sql}`);
    }
    // Signed in but without an email in the token: the helper itself says no.
    await db.query("select set_config('request.jwt.claims', $1, false)", [
      JSON.stringify({ sub: PEOPLE.owner, role: 'authenticated' }),
    ]);
    await db.exec('set role authenticated');
    try {
      for (const sql of calls.slice(0, 3)) {
        await assert.rejects(db.query(sql), { code: '42501', message: 'reason:sign_in_required' });
      }
    } finally {
      await db.exec('reset role');
    }
    // The plan helper answers only inside the insert trigger, even for a valid caller.
    await assert.rejects(run(USERS.admin, calls[3] ?? ''), DENIED);
    await assert.rejects(run(PEOPLE.owner, calls[3] ?? ''), DENIED);
  });

  it('has dropped the old functions (#487)', async () => {
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from pg_proc where pronamespace = 'public'::regnamespace
       and proname in ('portal_me', 'portal_find_supplier', 'portal_request_link',
         'portal_accept_invite')`,
    );
    assert.equal(rows[0]?.n, 0);
  });
});
