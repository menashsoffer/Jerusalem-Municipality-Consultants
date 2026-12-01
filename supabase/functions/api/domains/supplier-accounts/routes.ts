import { Hono } from 'hono';

import type { ApiEnv, AppDeps } from '../../server/context.ts';
import { asUser } from '../../server/db.ts';
import { output } from '../../server/errors.ts';
import { input } from '../../server/input.ts';
import {
  areaSchema,
  decideSchema,
  documentDecisionSchema,
  inviteSchema,
  invitedSchema,
  revokeSchema,
  rowsSchema,
} from './schemas.ts';
import {
  decideAccount,
  decideDocument,
  invite,
  pendingDocuments,
  pendingLinks,
  revokeAccount,
  supplierAccounts,
} from './service.ts';

// /api/supplier-accounts/...: inviting, deciding and revoking a supplier's links, the queues
// of waiting links and documents, and who is linked to one supplier.

export function supplierAccountRoutes(deps: AppDeps): Hono<ApiEnv> {
  const routes = new Hono<ApiEnv>();
  routes.post('/invite', async (c) => {
    const request = await input(c.req.raw, inviteSchema);
    const id = await asUser(deps.db, c.get('caller'), (db) => invite({ db }, request));
    return c.json(output(invitedSchema, { invite_id: id }));
  });
  routes.post('/decide', async (c) => {
    const decision = await input(c.req.raw, decideSchema);
    await asUser(deps.db, c.get('caller'), (db) => decideAccount({ db }, decision));
    return c.body(null, 204);
  });
  routes.post('/revoke', async (c) => {
    const revocation = await input(c.req.raw, revokeSchema);
    await asUser(deps.db, c.get('caller'), (db) => revokeAccount({ db }, revocation));
    return c.body(null, 204);
  });
  routes.get('/link-queue', async (c) => {
    const rows = await asUser(deps.db, c.get('caller'), (db) => pendingLinks({ db }));
    return c.json(output(rowsSchema, rows));
  });
  routes.post('/area', async (c) => {
    const { supplier } = await input(c.req.raw, areaSchema);
    const rows = await asUser(deps.db, c.get('caller'), (db) => supplierAccounts({ db }, supplier));
    return c.json(output(rowsSchema, rows));
  });
  routes.get('/documents/queue', async (c) => {
    const rows = await asUser(deps.db, c.get('caller'), (db) => pendingDocuments({ db }));
    return c.json(output(rowsSchema, rows));
  });
  routes.post('/documents/decide', async (c) => {
    const decision = await input(c.req.raw, documentDecisionSchema);
    await asUser(deps.db, c.get('caller'), (db) => decideDocument({ db }, decision));
    return c.body(null, 204);
  });
  return routes;
}
