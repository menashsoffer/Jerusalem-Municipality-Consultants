import { Hono } from 'hono';

import type { ApiEnv, AppDeps } from '../../server/context.ts';
import { asUser } from '../../server/db.ts';
import { output } from '../../server/errors.ts';
import { input } from '../../server/input.ts';
import {
  answerSchema,
  approachListSchema,
  awardSchema,
  countSchema,
  extendSchema,
  lastListSchema,
  lastSchema,
  listSchema,
  recordSchema,
  savedAnswerSchema,
} from './schemas.ts';
import {
  awardRequest,
  extendDeadline,
  lastApproached,
  listApproaches,
  recordAnswer,
  recordApproaches,
} from './service.ts';

// POST /api/approaches/...: approaching suppliers for a request, moving deadlines, recording
// answers that reached staff, reading them back and picking the winner.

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
  routes.post('/list', async (c) => {
    const { request } = await input(c.req.raw, listSchema);
    const list = await asUser(deps.db, c.get('caller'), (db) => listApproaches({ db }, request));
    return c.json(output(approachListSchema, list));
  });
  routes.post('/last', async (c) => {
    const { suppliers } = await input(c.req.raw, lastSchema);
    const last = await asUser(deps.db, c.get('caller'), (db) => lastApproached({ db }, suppliers));
    return c.json(output(lastListSchema, last));
  });
  routes.post('/award', async (c) => {
    const award = await input(c.req.raw, awardSchema);
    await asUser(deps.db, c.get('caller'), (db) => awardRequest({ db }, award));
    return c.body(null, 204);
  });
  return routes;
}
