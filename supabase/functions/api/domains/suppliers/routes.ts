import { Hono } from 'hono';

import type { ApiEnv, AppDeps } from '../../server/context.ts';
import { asUser } from '../../server/db.ts';
import { input } from '../../server/input.ts';
import { cancelChangeSchema, statusSchema } from './schemas.ts';
import { cancelChange, setStatus } from './service.ts';

// POST /api/suppliers/{status,cancel-change}: a supplier's status, and a waiting change.

export function supplierRoutes(deps: AppDeps): Hono<ApiEnv> {
  const routes = new Hono<ApiEnv>();
  routes.post('/status', async (c) => {
    const change = await input(c.req.raw, statusSchema);
    await asUser(deps.db, c.get('caller'), (db) => setStatus({ db }, change));
    return c.body(null, 204);
  });
  routes.post('/cancel-change', async (c) => {
    const cancellation = await input(c.req.raw, cancelChangeSchema);
    await asUser(deps.db, c.get('caller'), (db) => cancelChange({ db }, cancellation));
    return c.body(null, 204);
  });
  return routes;
}
