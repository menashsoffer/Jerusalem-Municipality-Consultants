import { Hono } from 'hono';

import type { ApiEnv, AppDeps } from '../../server/context.ts';
import { asUser } from '../../server/db.ts';
import { output } from '../../server/errors.ts';
import { input } from '../../server/input.ts';
import { snapshotInput, snapshotSchema } from './schemas.ts';
import { snapshot } from './service.ts';

// POST /api/catalog/snapshot: the caller's access and the catalog, or `unchanged` when the
// browser already holds this version.

export function catalogRoutes(deps: AppDeps): Hono<ApiEnv> {
  const routes = new Hono<ApiEnv>();
  routes.post('/snapshot', async (c) => {
    const body = await input(c.req.raw, snapshotInput);
    const caller = c.get('caller');
    const answer = await asUser(deps.db, caller, (db) =>
      snapshot({ db, userId: caller.userId }, body.known_version ?? null),
    );
    return c.json(output(snapshotSchema, answer));
  });
  return routes;
}
