import { Hono } from 'hono';

import type { ApiEnv, AppDeps } from '../../server/context.ts';
import { asUser } from '../../server/db.ts';
import { output } from '../../server/errors.ts';
import { input } from '../../server/input.ts';
import { decidedSchema, kindDecisionSchema, suggestedSchema } from './schemas.ts';
import { decide, suggest } from './service.ts';

// /api/identifiers/kinds/...: an admin asks for kind suggestions; an editor, unit manager or
// admin accepts or rejects one.

export function identifierRoutes(deps: AppDeps): Hono<ApiEnv> {
  const routes = new Hono<ApiEnv>();
  routes.post('/kinds/suggest', async (c) => {
    const found = await asUser(deps.db, c.get('caller'), (db) => suggest({ db }));
    return c.json(output(suggestedSchema, found));
  });
  routes.post('/kinds/decide', async (c) => {
    const body = await input(c.req.raw, kindDecisionSchema);
    const decided = await asUser(deps.db, c.get('caller'), (db) => decide({ db }, body));
    return c.json(output(decidedSchema, decided));
  });
  return routes;
}
