import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

import type { PGlite } from '@electric-sql/pglite';

import { ACCESS_FIXTURE, USERS } from './access-fixture.ts';
import { as, count, migratedDatabase } from './pglite.ts';

// Saving a request, recording approaches and the last approach date moved to the api route
// tests (api-engagements-rules-test.ts, api-approaches-parity-test.ts and
// api-approaches-read-parity-test.ts).

const DRAFT = { estimated_value: 120000, value_includes_vat: false, requested_exemption: null };

async function errorCode(action: Promise<unknown>): Promise<string | undefined> {
  try {
    await action;
    return undefined;
  } catch (error) {
    return (error as { code?: string }).code;
  }
}

function preview(db: PGlite, user: string, draft: unknown) {
  return as(db, user, async () => {
    const result = await db.query<{ input: { request: { subject_key: null }; related: null } }>(
      'select public.route_check_preview_input($1::jsonb, $2) as input',
      [JSON.stringify(draft), '2026-11-17'],
    );
    return result.rows[0]?.input;
  });
}

describe('engagement shortlist', () => {
  let db: PGlite;
  before(async () => {
    db = await migratedDatabase();
    await db.exec(ACCESS_FIXTURE);
  });
  after(async () => {
    await db.close();
  });

  it('lets a viewer and an auditor check a draft route without saving it', async () => {
    const before = await count(db, 'select 1 from public.engagement_requests');
    for (const user of [USERS.viewer, USERS.auditor, USERS.editor]) {
      const input = await preview(db, user, DRAFT);
      assert.ok(input);
      assert.equal(input.request.subject_key, null);
      assert.equal(input.related, null);
    }
    assert.equal(await count(db, 'select 1 from public.engagement_requests'), before);
    assert.equal(await count(db, 'select 1 from public.route_checks'), 0);
  });

  it('rejects a malformed draft and users who are not members', async () => {
    const bad = [{ ...DRAFT, estimated_value: '1' }, { ...DRAFT, requested_exemption: '9' }, []];
    for (const draft of bad) {
      assert.equal(await errorCode(preview(db, USERS.viewer, draft)), 'PT400');
    }
    assert.equal(await errorCode(preview(db, USERS.pending, DRAFT)), 'PT403');
    assert.equal(await errorCode(preview(db, USERS.blocked, DRAFT)), 'PT403');
  });
});
