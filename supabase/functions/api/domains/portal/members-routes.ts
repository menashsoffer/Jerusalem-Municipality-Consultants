import { Hono } from 'hono';

import type { ApiEnv, AppDeps } from '../../server/context.ts';
import { asUser } from '../../server/db.ts';
import { output } from '../../server/errors.ts';
import { input } from '../../server/input.ts';
import {
  cancelRequestSchema,
  inviteRequestSchema,
  invitedSchema,
  membersRequestSchema,
  membersSchema,
  removeRequestSchema,
} from './members-schemas.ts';
import { cancelInvite, inviteMember, listMembers, removeMember } from './members-service.ts';

// /api/portal/members...: the people of a supplier, for its owners.

export function membersRoutes(deps: AppDeps): Hono<ApiEnv> {
  const routes = new Hono<ApiEnv>();
  routes.post('/', async (c) => {
    const { supplier_id: supplier } = await input(c.req.raw, membersRequestSchema);
    const body = await asUser(deps.db, c.get('caller'), (db) => listMembers({ db }, supplier));
    return c.json(output(membersSchema, body));
  });
  routes.post('/invite', async (c) => {
    const request = await input(c.req.raw, inviteRequestSchema);
    const id = await asUser(deps.db, c.get('caller'), (db) => inviteMember({ db }, request));
    return c.json(output(invitedSchema, { invite_id: id }));
  });
  routes.post('/cancel-invite', async (c) => {
    const { invite_id: invite } = await input(c.req.raw, cancelRequestSchema);
    await asUser(deps.db, c.get('caller'), (db) => cancelInvite({ db }, invite));
    return c.body(null, 204);
  });
  routes.post('/remove', async (c) => {
    const { account_id: account } = await input(c.req.raw, removeRequestSchema);
    await asUser(deps.db, c.get('caller'), (db) => removeMember({ db }, account));
    return c.body(null, 204);
  });
  return routes;
}
