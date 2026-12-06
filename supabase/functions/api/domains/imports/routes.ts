import { Hono } from 'hono';

import type { ApiEnv, AppDeps } from '../../server/context.ts';
import { asUser } from '../../server/db.ts';
import { output } from '../../server/errors.ts';
import { input } from '../../server/input.ts';
import {
  appliedSchema,
  applySchema,
  decidedSchema,
  decideSchema,
  stageSchema,
  stagedSchema,
} from './schemas.ts';
import { applyBatch, decideRows, stageExcel } from './service.ts';

// POST /api/imports/excel/<step>: an admin stages an Excel file's rows, decides them and
// applies the decided ones. Admin only; the old SQL functions answer the same way.

export function importRoutes(deps: AppDeps): Hono<ApiEnv> {
  const routes = new Hono<ApiEnv>();
  routes.post('/excel/stage', async (c) => {
    const { batch } = await input(c.req.raw, stageSchema);
    const staged = await asUser(deps.db, c.get('caller'), (db) => stageExcel({ db }, batch));
    return c.json(output(stagedSchema, staged));
  });
  routes.post('/excel/decide', async (c) => {
    const { decisions } = await input(c.req.raw, decideSchema);
    const changed = await asUser(deps.db, c.get('caller'), (db) => decideRows({ db }, decisions));
    return c.json(output(decidedSchema, changed));
  });
  routes.post('/excel/apply', async (c) => {
    const { batch } = await input(c.req.raw, applySchema);
    const applied = await asUser(deps.db, c.get('caller'), (db) => applyBatch({ db }, batch));
    return c.json(output(appliedSchema, applied));
  });
  return routes;
}
