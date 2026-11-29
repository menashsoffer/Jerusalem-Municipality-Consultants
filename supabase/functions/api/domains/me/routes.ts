import { Hono } from 'hono';

import type { ApiEnv, AppDeps } from '../../server/context.ts';
import { asUser } from '../../server/db.ts';
import { output } from '../../server/errors.ts';
import { meSchema } from './schemas.ts';
import { whoAmI } from './service.ts';

// GET /api/me: the signed-in person's profile state and current roles.

export function meRoutes(deps: AppDeps): Hono<ApiEnv> {
  const routes = new Hono<ApiEnv>();
  routes.get('/', async (c) => {
    const caller = c.get('caller');
    const me = await asUser(deps.db, caller, (db) =>
      whoAmI({ db, userId: caller.userId, now: deps.now() }),
    );
    return c.json(output(meSchema, me));
  });
  return routes;
}
