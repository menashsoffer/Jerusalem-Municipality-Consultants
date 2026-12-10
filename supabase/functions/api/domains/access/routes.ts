import { Hono } from 'hono';

import type { ApiEnv, AppDeps } from '../../server/context.ts';
import { asUser } from '../../server/db.ts';
import { output } from '../../server/errors.ts';
import { input } from '../../server/input.ts';
import {
  approveSchema,
  cancelChangeSchema,
  changeDecisionSchema,
  grantedSchema,
  grantSchema,
  changeRequestSchema,
  profileDecisionSchema,
  requestedSchema,
  revokeGrantSchema,
} from './schemas.ts';
import {
  approveProfile,
  cancelChange,
  decideChange,
  decideProfile,
  grantRole,
  requestChange,
  revokeRole,
} from './service.ts';

// /api/access/...: deciding and approving profiles, granting and revoking roles, asking for,
// deciding and cancelling access change requests.

export function accessRoutes(deps: AppDeps): Hono<ApiEnv> {
  const routes = new Hono<ApiEnv>();
  routes.post('/profiles/decide', async (c) => {
    const decision = await input(c.req.raw, profileDecisionSchema);
    await asUser(deps.db, c.get('caller'), (db) => decideProfile({ db }, decision));
    return c.body(null, 204);
  });
  routes.post('/profiles/approve', async (c) => {
    const approval = await input(c.req.raw, approveSchema);
    await asUser(deps.db, c.get('caller'), (db) => approveProfile({ db }, approval));
    return c.body(null, 204);
  });
  routes.post('/grants', async (c) => {
    const grant = await input(c.req.raw, grantSchema);
    const id = await asUser(deps.db, c.get('caller'), (db) => grantRole({ db }, grant));
    return c.json(output(grantedSchema, { grant_id: id }));
  });
  routes.post('/grants/revoke', async (c) => {
    const revocation = await input(c.req.raw, revokeGrantSchema);
    await asUser(deps.db, c.get('caller'), (db) => revokeRole({ db }, revocation));
    return c.body(null, 204);
  });
  routes.post('/changes/request', async (c) => {
    const change = await input(c.req.raw, changeRequestSchema);
    const id = await asUser(deps.db, c.get('caller'), (db) => requestChange({ db }, change));
    return c.json(output(requestedSchema, { request_id: id }));
  });
  routes.post('/changes/decide', async (c) => {
    const decision = await input(c.req.raw, changeDecisionSchema);
    await asUser(deps.db, c.get('caller'), (db) => decideChange({ db }, decision));
    return c.body(null, 204);
  });
  routes.post('/changes/cancel', async (c) => {
    const cancellation = await input(c.req.raw, cancelChangeSchema);
    await asUser(deps.db, c.get('caller'), (db) => cancelChange({ db }, cancellation));
    return c.body(null, 204);
  });
  return routes;
}
