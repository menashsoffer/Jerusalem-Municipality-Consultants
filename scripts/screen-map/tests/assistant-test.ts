import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { assistantField } from '../assistant.ts';

const COVERS = {
  admin_overview: { rpc: ['admin_overview'], api: [] },
  waiting_for_me: { rpc: ['admin_overview', 'home_overview'], api: [] },
  propose_engagement_request: { rpc: [], api: ['engagements/create'] },
};

describe('assistantField', () => {
  it('splits covered and missing calls', () => {
    const field = assistantField({ rpc: ['zeta', 'admin_overview'], api: [] }, COVERS);
    assert.deepEqual(field.covered.rpc, { admin_overview: ['admin_overview', 'waiting_for_me'] });
    assert.deepEqual(field.missing, { rpc: ['zeta'], api: [] });
  });

  it('covers an api route', () => {
    const field = assistantField({ rpc: [], api: ['engagements/create', 'x/y'] }, COVERS);
    assert.deepEqual(field.covered.api, { 'engagements/create': ['propose_engagement_request'] });
    assert.deepEqual(field.missing.api, ['x/y']);
  });

  it('is empty for a screen with no server calls', () => {
    assert.deepEqual(assistantField({ rpc: [], api: [] }, COVERS), {
      covered: { rpc: {}, api: {} },
      missing: { rpc: [], api: [] },
    });
  });
});
