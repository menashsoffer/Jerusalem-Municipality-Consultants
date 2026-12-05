import { Hono } from 'hono';

import type { ApiEnv, AppDeps } from '../../server/context.ts';
import { asUser } from '../../server/db.ts';
import { output } from '../../server/errors.ts';
import { input } from '../../server/input.ts';
import {
  cancelChangeSchema,
  changeSchema,
  checkResultSchema,
  decisionSchema,
  detailResultSchema,
  detailSchema,
  membershipSchema,
  savedMembershipSchema,
  statusSchema,
  submittedSchema,
} from './schemas.ts';
import {
  cancelChange,
  checkChange,
  decideChange,
  saveMembership,
  setStatus,
  submitChange,
  supplierDetail,
} from './service.ts';

// POST /api/suppliers/...: a supplier's status, and checking, saving, deciding and cancelling
// a change to its name, kind or contacts, the supplier page's rows and adding it to a pool.

export function supplierRoutes(deps: AppDeps): Hono<ApiEnv> {
  const routes = new Hono<ApiEnv>();
  routes.post('/status', async (c) => {
    const change = await input(c.req.raw, statusSchema);
    await asUser(deps.db, c.get('caller'), (db) => setStatus({ db }, change));
    return c.body(null, 204);
  });
  routes.post('/cancel-change', async (c) => {
    const cancellation = await input(c.req.raw, cancelChangeSchema);
    await asUser(deps.db, c.get('caller'), (db) => cancelChange({ db }, cancellation));
    return c.body(null, 204);
  });
  routes.post('/check-change', async (c) => {
    const { change } = await input(c.req.raw, changeSchema);
    const result = await asUser(deps.db, c.get('caller'), (db) => checkChange({ db }, change));
    return c.json(output(checkResultSchema, result));
  });
  routes.post('/submit-change', async (c) => {
    const { change } = await input(c.req.raw, changeSchema);
    const saved = await asUser(deps.db, c.get('caller'), (db) => submitChange({ db }, change));
    return c.json(output(submittedSchema, saved), 201);
  });
  routes.post('/decide-change', async (c) => {
    const decision = await input(c.req.raw, decisionSchema);
    await asUser(deps.db, c.get('caller'), (db) => decideChange({ db }, decision));
    return c.body(null, 204);
  });
  routes.post('/detail', async (c) => {
    const { supplier } = await input(c.req.raw, detailSchema);
    const detail = await asUser(deps.db, c.get('caller'), (db) => supplierDetail({ db }, supplier));
    return c.json(output(detailResultSchema, detail));
  });
  routes.post('/save-membership', async (c) => {
    const membership = await input(c.req.raw, membershipSchema);
    const supplier = await asUser(deps.db, c.get('caller'), (db) =>
      saveMembership({ db }, membership),
    );
    return c.json(output(savedMembershipSchema, { supplier }), 201);
  });
  return routes;
}
