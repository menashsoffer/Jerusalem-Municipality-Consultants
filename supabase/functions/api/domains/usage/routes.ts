import { Hono } from 'hono';

import type { ApiEnv, AppDeps } from '../../server/context.ts';
import { asUser } from '../../server/db.ts';
import { output } from '../../server/errors.ts';
import { input } from '../../server/input.ts';
import { eventsSchema, summaryAnswerSchema, summarySchema } from './schemas.ts';
import { summary, telemetry, usageEvents } from './service.ts';

// /api/usage/...: the admin usage dashboard, and the usage and error reports every member's
// site sends.

export function usageRoutes(deps: AppDeps): Hono<ApiEnv> {
  const routes = new Hono<ApiEnv>();
  routes.post('/summary', async (c) => {
    const body = await input(c.req.raw, summarySchema);
    const found = await asUser(deps.db, c.get('caller'), (db) => summary({ db }, body));
    return c.json(output(summaryAnswerSchema, found));
  });
  routes.post('/events', async (c) => {
    const body = await input(c.req.raw, eventsSchema);
    await asUser(deps.db, c.get('caller'), (db) => usageEvents({ db }, body));
    return c.body(null, 204);
  });
  routes.post('/telemetry', async (c) => {
    const body = await input(c.req.raw, eventsSchema);
    await asUser(deps.db, c.get('caller'), (db) => telemetry({ db }, body));
    return c.body(null, 204);
  });
  return routes;
}
