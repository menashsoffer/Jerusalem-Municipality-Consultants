import { Hono } from 'hono';

import type { ApiEnv, AppDeps } from '../../server/context.ts';
import { asUser } from '../../server/db.ts';
import { output } from '../../server/errors.ts';
import { input } from '../../server/input.ts';
import {
  answerSchema,
  countSchema,
  extendSchema,
  recordSchema,
  savedAnswerSchema,
} from './schemas.ts';
import { extendDeadline, recordAnswer, recordApproaches } from './service.ts';

// POST /api/approaches/{record,extend,answer}: approaching suppliers for a request, moving
// deadlines and recording answers that reached staff.

export function approachRoutes(deps: AppDeps): Hono<ApiEnv> {
  const routes = new Hono<ApiEnv>();
  routes.post('/record', async (c) => {
    const recording = await input(c.req.raw, recordSchema);
    const added = await asUser(deps.db, c.get('caller'), (db) =>
      recordApproaches({ db }, recording),
    );
    return c.json(output(countSchema, added));
  });
  routes.post('/extend', async (c) => {
    const extension = await input(c.req.raw, extendSchema);
    const moved = await asUser(deps.db, c.get('caller'), (db) => extendDeadline({ db }, extension));
    return c.json(output(countSchema, moved));
  });
  routes.post('/answer', async (c) => {
    const answer = await input(c.req.raw, answerSchema);
    const saved = await asUser(deps.db, c.get('caller'), (db) => recordAnswer({ db }, answer));
    return c.json(output(savedAnswerSchema, saved), 201);
  });
  return routes;
}
