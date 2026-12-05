// addresses_to_check, load_control and error_cases as private functions for the api function
// (#380): only authenticated may run them, the role check is inside, and the public
// functions are still there and answer as before.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { ACCESS_FIXTURE, USERS } from './access-fixture.ts';
import { as, migratedDatabase } from './pglite.ts';

const ADDRESSES = 'private.addresses_to_check()';
const LOAD = 'private.load_control()';
const ERRORS = 'private.error_cases(7)';
const CALLS = [ADDRESSES, LOAD, ERRORS];

describe('admin queue reads as the user', () => {
  let db: PGlite;
  const run = (user: string, call: string) => as(db, user, () => db.query(`select * from ${call}`));

  before(async () => {
    db = await migratedDatabase();
    await db.exec(ACCESS_FIXTURE);
  });
  after(async () => {
    await db.close();
  });

  it('refuses anon and lets authenticated execute', async () => {
    for (const call of CALLS) {
      await assert.rejects(
        db.exec(`set role anon; select * from ${call}`).finally(() => db.exec('reset role')),
        { code: '42501' },
        call,
      );
    }
    await run(USERS.admin, ADDRESSES);
  });

  it('lets only an admin list addresses or read errors', async () => {
    for (const call of [ADDRESSES, ERRORS]) {
      for (const role of ['auditor', 'manager', 'editor', 'viewer'] as const) {
        await assert.rejects(run(USERS[role], call), { code: '42501' }, `${role} ${call}`);
      }
      await run(USERS.admin, call);
    }
  });

  it('lets an admin or an auditor read load control', async () => {
    for (const role of ['admin', 'auditor'] as const) await run(USERS[role], LOAD);
    for (const role of ['manager', 'editor', 'viewer'] as const) {
      await assert.rejects(run(USERS[role], LOAD), { code: '42501' }, role);
    }
  });

  it('checks the admin before the range', async () => {
    await assert.rejects(run(USERS.auditor, 'private.error_cases(0)'), { code: '42501' });
    await assert.rejects(run(USERS.admin, 'private.error_cases(0)'), { code: '22023' });
    await assert.rejects(run(USERS.admin, 'private.error_cases(3651)'), { code: '22023' });
    await run(USERS.admin, 'private.error_cases(null)');
  });

  it('keeps the public functions', async () => {
    await run(USERS.admin, 'public.addresses_to_check()');
    await run(USERS.admin, 'public.load_control()');
    await run(USERS.admin, 'public.error_cases()');
    await assert.rejects(run(USERS.editor, 'public.load_control()'), { code: '42501' });
  });
});
