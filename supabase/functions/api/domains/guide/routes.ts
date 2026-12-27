import { Hono } from 'hono';

import type { ApiEnv, AppDeps } from '../../server/context.ts';
import { asUser } from '../../server/db.ts';
import { output } from '../../server/errors.ts';
import { input } from '../../server/input.ts';
import {
  indexSchema,
  processInputSchema,
  processSchema,
  searchInputSchema,
  searchSchema,
} from './schemas.ts';
import { guideIndex, guideProcess, guideSearch } from './service.ts';

// /api/guide/...: the procurement guide for every member. GET index is the menu and the list
// of processes; POST process is one process with its steps; POST search finds processes by words.

export function guideRoutes(deps: AppDeps): Hono<ApiEnv> {
  const routes = new Hono<ApiEnv>();
  routes.get('/index', async (c) => {
    const found = await asUser(deps.db, c.get('caller'), (db) => guideIndex({ db }));
    return c.json(output(indexSchema, found));
  });
  routes.post('/process', async (c) => {
    const body = await input(c.req.raw, processInputSchema);
    const found = await asUser(deps.db, c.get('caller'), (db) => guideProcess({ db }, body));
    return c.json(output(processSchema, found));
  });
  routes.post('/search', async (c) => {
    const body = await input(c.req.raw, searchInputSchema);
    const found = await asUser(deps.db, c.get('caller'), (db) => guideSearch({ db }, body));
    return c.json(output(searchSchema, found));
  });
  return routes;
}
