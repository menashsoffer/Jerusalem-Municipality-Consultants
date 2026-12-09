import { Hono } from 'hono';

import type { ApiEnv, AppDeps } from '../../server/context.ts';
import { asUser } from '../../server/db.ts';
import { output } from '../../server/errors.ts';
import { input } from '../../server/input.ts';
import {
  cancelChangeSchema,
  changesSchema,
  documentSchema,
  documentsSchema,
  proposedSchema,
  proposeSchema,
  saveDocumentSchema,
  supplierBodySchema,
  supplierSchema,
} from './supplier-schemas.ts';
import {
  cancelChange,
  changesOf,
  documentsOf,
  proposeChange,
  saveDocument,
  supplierOf,
} from './supplier-service.ts';

// /api/portal/supplier, changes, changes/propose, changes/cancel, documents and
// documents/save: the supplier's own file, its change proposals and its documents.

export function supplierRoutes(deps: AppDeps): Hono<ApiEnv> {
  const routes = new Hono<ApiEnv>();
  routes.post('/supplier', async (c) => {
    const { supplier_id: supplier } = await input(c.req.raw, supplierBodySchema);
    const body = await asUser(deps.db, c.get('caller'), (db) => supplierOf({ db }, supplier));
    return c.json(output(supplierSchema, body));
  });
  routes.post('/changes', async (c) => {
    const { supplier_id: supplier } = await input(c.req.raw, supplierBodySchema);
    const body = await asUser(deps.db, c.get('caller'), (db) => changesOf({ db }, supplier));
    return c.json(output(changesSchema, body));
  });
  routes.post('/changes/propose', async (c) => {
    const request = await input(c.req.raw, proposeSchema);
    const body = await asUser(deps.db, c.get('caller'), (db) => proposeChange({ db }, request));
    return c.json(output(proposedSchema, body));
  });
  routes.post('/changes/cancel', async (c) => {
    const { request_id: request } = await input(c.req.raw, cancelChangeSchema);
    await asUser(deps.db, c.get('caller'), (db) => cancelChange({ db }, request));
    return c.body(null, 204);
  });
  routes.post('/documents', async (c) => {
    const { supplier_id: supplier } = await input(c.req.raw, supplierBodySchema);
    const body = await asUser(deps.db, c.get('caller'), (db) => documentsOf({ db }, supplier));
    return c.json(output(documentsSchema, body));
  });
  routes.post('/documents/save', async (c) => {
    const request = await input(c.req.raw, saveDocumentSchema);
    const body = await asUser(deps.db, c.get('caller'), (db) => saveDocument({ db }, request));
    return c.json(output(documentSchema, body));
  });
  return routes;
}
