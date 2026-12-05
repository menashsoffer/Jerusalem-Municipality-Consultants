import { Hono } from 'hono';

import type { ApiEnv, AppDeps } from '../../server/context.ts';
import { asUser } from '../../server/db.ts';
import { output } from '../../server/errors.ts';
import { input } from '../../server/input.ts';
import { adminSchema, homeSchema, searchSchema } from './schemas.ts';
import { adminOverview, homeOverview, recordSearch } from './service.ts';

// GET /api/overview/home and /admin: the home screen's counts. POST /api/overview/search:
// counts a search word for the popular searches.

const jerusalemDay = (iso: string) =>
  new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Asia/Jerusalem' });

export function overviewRoutes(deps: AppDeps): Hono<ApiEnv> {
  const routes = new Hono<ApiEnv>();
  routes.get('/home', async (c) => {
    const today = jerusalemDay(deps.now());
    const home = await asUser(deps.db, c.get('caller'), (db) => homeOverview({ db, today }));
    return c.json(output(homeSchema, home));
  });
  routes.get('/admin', async (c) => {
    const counts = await asUser(deps.db, c.get('caller'), (db) => adminOverview({ db }));
    return c.json(output(adminSchema, counts));
  });
  routes.post('/search', async (c) => {
    const { query } = await input(c.req.raw, searchSchema);
    await asUser(deps.db, c.get('caller'), (db) => recordSearch({ db }, query));
    return c.body(null, 204);
  });
  return routes;
}
