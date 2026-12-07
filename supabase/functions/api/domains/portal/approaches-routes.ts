import { Hono } from 'hono';

import type { ApiEnv, AppDeps } from '../../server/context.ts';
import { asUser } from '../../server/db.ts';
import { output } from '../../server/errors.ts';
import { input } from '../../server/input.ts';
import { approachesRequestSchema, approachesSchema } from './approaches-schemas.ts';
import { listApproaches } from './approaches-service.ts';

// /api/portal/approaches: the approaches of a supplier, for the people linked to it.

export function approachesRoutes(deps: AppDeps): Hono<ApiEnv> {
  const routes = new Hono<ApiEnv>();
  routes.post('/', async (c) => {
    const { supplier_id: supplier } = await input(c.req.raw, approachesRequestSchema);
    const body = await asUser(deps.db, c.get('caller'), (db) => listApproaches({ db }, supplier));
    return c.json(output(approachesSchema, body));
  });
  return routes;
}
