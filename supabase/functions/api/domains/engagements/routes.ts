import { Hono } from 'hono';

import type { ApiEnv, AppDeps } from '../../server/context.ts';
import { asUser } from '../../server/db.ts';
import { output } from '../../server/errors.ts';
import { input } from '../../server/input.ts';
import { cancelSchema, createdSchema, createSchema, updateSchema } from './schemas.ts';
import { cancelRequest, createRequest, updateRequest } from './service.ts';

// POST /api/engagements/{create,update,cancel}: a unit's engagement requests.

export function engagementRoutes(deps: AppDeps): Hono<ApiEnv> {
  const routes = new Hono<ApiEnv>();
  routes.post('/create', async (c) => {
    const draft = await input(c.req.raw, createSchema);
    const created = await asUser(deps.db, c.get('caller'), (db) => createRequest({ db }, draft));
    return c.json(output(createdSchema, created), 201);
  });
  routes.post('/update', async (c) => {
    const change = await input(c.req.raw, updateSchema);
    await asUser(deps.db, c.get('caller'), (db) => updateRequest({ db }, change));
    return c.body(null, 204);
  });
  routes.post('/cancel', async (c) => {
    const cancellation = await input(c.req.raw, cancelSchema);
    await asUser(deps.db, c.get('caller'), (db) => cancelRequest({ db }, cancellation));
    return c.body(null, 204);
  });
  return routes;
}
