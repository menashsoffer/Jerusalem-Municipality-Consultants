import { Hono } from 'hono';

import type { ApiEnv, AppDeps } from '../../server/context.ts';
import { asUser } from '../../server/db.ts';
import { output } from '../../server/errors.ts';
import { input } from '../../server/input.ts';
import {
  answerOutputSchema,
  answerRequestSchema,
  approachesRequestSchema,
  approachesSchema,
  withdrawRequestSchema,
} from './approaches-schemas.ts';
import { answerApproach, listApproaches, withdrawAnswer } from './approaches-service.ts';

// /api/portal/approaches...: the approaches of a supplier and its answers, for the people
// linked to it.

export function approachesRoutes(deps: AppDeps): Hono<ApiEnv> {
  const routes = new Hono<ApiEnv>();
  routes.post('/', async (c) => {
    const { supplier_id: supplier } = await input(c.req.raw, approachesRequestSchema);
    const body = await asUser(deps.db, c.get('caller'), (db) => listApproaches({ db }, supplier));
    return c.json(output(approachesSchema, body));
  });
  routes.post('/answer', async (c) => {
    const request = await input(c.req.raw, answerRequestSchema);
    const body = await asUser(deps.db, c.get('caller'), (db) => answerApproach({ db }, request));
    return c.json(output(answerOutputSchema, body));
  });
  routes.post('/withdraw', async (c) => {
    const { response_id: response } = await input(c.req.raw, withdrawRequestSchema);
    await asUser(deps.db, c.get('caller'), (db) => withdrawAnswer({ db }, response));
    return c.body(null, 204);
  });
  return routes;
}
