import { Hono } from 'hono';

import type { ApiEnv, AppDeps } from '../../server/context.ts';
import { asUser } from '../../server/db.ts';
import { output } from '../../server/errors.ts';
import { input } from '../../server/input.ts';
import { approachesRoutes } from './approaches-routes.ts';
import { membersRoutes } from './members-routes.ts';
import {
  acceptSchema,
  findSchema,
  foundSchema,
  linkRequestSchema,
  linkSchema,
  meSchema,
} from './schemas.ts';
import { supplierRoutes } from './supplier-routes.ts';
import { acceptInvite, findSupplier, requestLink, whoAmI } from './service.ts';

// /api/portal/...: who the caller is on the supplier side, finding a supplier by number,
// requesting a link and accepting an invite.

export function portalRoutes(deps: AppDeps): Hono<ApiEnv> {
  const routes = new Hono<ApiEnv>();
  routes.get('/me', async (c) => {
    const body = await asUser(deps.db, c.get('caller'), (db) => whoAmI({ db }));
    return c.json(output(meSchema, body));
  });
  routes.post('/find-supplier', async (c) => {
    const request = await input(c.req.raw, findSchema);
    const body = await asUser(deps.db, c.get('caller'), (db) => findSupplier({ db }, request));
    return c.json(output(foundSchema, body));
  });
  routes.post('/link-request', async (c) => {
    const request = await input(c.req.raw, linkRequestSchema);
    const body = await asUser(deps.db, c.get('caller'), (db) => requestLink({ db }, request));
    return c.json(output(linkSchema, body));
  });
  routes.post('/invites/accept', async (c) => {
    const { invite_id: invite } = await input(c.req.raw, acceptSchema);
    const body = await asUser(deps.db, c.get('caller'), (db) => acceptInvite({ db }, invite));
    return c.json(output(linkSchema, body));
  });
  routes.route('/', supplierRoutes(deps));
  routes.route('/members', membersRoutes(deps));
  routes.route('/approaches', approachesRoutes(deps));
  return routes;
}
