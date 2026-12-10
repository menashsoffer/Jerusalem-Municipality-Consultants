import { Hono } from 'hono';

import type { ApiEnv, AppDeps } from '../../server/context.ts';
import { asUser } from '../../server/db.ts';
import { output } from '../../server/errors.ts';
import { input } from '../../server/input.ts';
import {
  membershipDecisionSchema,
  reviewDetailSchema,
  reviewSchema,
  reviewsSchema,
  validitySchema,
} from './schemas.ts';
import { decideMembership, listReviews, readReview, setValidity } from './service.ts';

// Registry verification for an admin or a unit manager.

export function registryRoutes(deps: AppDeps): Hono<ApiEnv> {
  const routes = new Hono<ApiEnv>();
  routes.get('/reviews', async (c) => {
    const found = await asUser(deps.db, c.get('caller'), (db) => listReviews({ db }));
    return c.json(output(reviewsSchema, found));
  });
  routes.post('/review', async (c) => {
    const body = await input(c.req.raw, reviewSchema);
    const found = await asUser(deps.db, c.get('caller'), (db) => readReview({ db }, body));
    return c.json(output(reviewDetailSchema, found));
  });
  routes.post('/validity', async (c) => {
    const body = await input(c.req.raw, validitySchema);
    await asUser(deps.db, c.get('caller'), (db) => setValidity({ db }, body));
    return c.body(null, 204);
  });
  routes.post('/memberships/decide', async (c) => {
    const body = await input(c.req.raw, membershipDecisionSchema);
    await asUser(deps.db, c.get('caller'), (db) => decideMembership({ db }, body));
    return c.body(null, 204);
  });
  return routes;
}
