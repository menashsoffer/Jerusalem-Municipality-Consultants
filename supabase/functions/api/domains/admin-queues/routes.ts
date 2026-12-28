import { Hono } from 'hono';

import type { ApiEnv, AppDeps } from '../../server/context.ts';
import { asUser } from '../../server/db.ts';
import { output } from '../../server/errors.ts';
import { input } from '../../server/input.ts';
import { bulkDecisionSchema, bulkResultSchema } from './bulk-schemas.ts';
import { decideTogether } from './bulk-service.ts';
import { inboxSchema } from './inbox-schemas.ts';
import { readInbox } from './inbox-service.ts';
import {
  addressesSchema,
  daysSchema,
  errorCasesSchema,
  loadControlSchema,
} from './read-schemas.ts';
import { readAddresses, readErrorCases, readLoadControl } from './read-service.ts';
import {
  categoryDecisionSchema,
  decidedSchema,
  identifierDecisionSchema,
  thresholdDecisionSchema,
} from './schemas.ts';
import { decideCategory, decideIdentifier, decideThreshold } from './service.ts';

// POST /api/admin-queues/<queue>/decide: an admin decides an identifier candidate, a monthly
// threshold proposal or a category request. Each answers 200 with the id it made, or null.
// GET /api/admin-queues/inbox: everything that waits for the caller's decision, in one list.
// POST /api/admin-queues/inbox/decide: decides up to 50 of them, each answered on its own.

export function adminQueueRoutes(deps: AppDeps): Hono<ApiEnv> {
  const routes = new Hono<ApiEnv>();
  routes.post('/identifier-candidates/decide', async (c) => {
    const decision = await input(c.req.raw, identifierDecisionSchema);
    const id = await asUser(deps.db, c.get('caller'), (db) => decideIdentifier({ db }, decision));
    return c.json(output(decidedSchema, { id }));
  });
  routes.post('/threshold-proposals/decide', async (c) => {
    const decision = await input(c.req.raw, thresholdDecisionSchema);
    const id = await asUser(deps.db, c.get('caller'), (db) => decideThreshold({ db }, decision));
    return c.json(output(decidedSchema, { id }));
  });
  routes.post('/category-requests/decide', async (c) => {
    const decision = await input(c.req.raw, categoryDecisionSchema);
    const id = await asUser(deps.db, c.get('caller'), (db) => decideCategory({ db }, decision));
    return c.json(output(decidedSchema, { id }));
  });
  routes.get('/inbox', async (c) => {
    const found = await asUser(deps.db, c.get('caller'), (db) => readInbox({ db }));
    return c.json(output(inboxSchema, found));
  });
  routes.post('/inbox/decide', async (c) => {
    const decision = await input(c.req.raw, bulkDecisionSchema);
    const done = await decideTogether(
      {
        run: (work) => asUser(deps.db, c.get('caller'), work),
        onFailure: ({ status, code }) =>
          deps.log?.({ requestId: c.get('requestId'), status, code }),
      },
      decision,
    );
    return c.json(output(bulkResultSchema, done));
  });
  routes.get('/addresses', async (c) => {
    const found = await asUser(deps.db, c.get('caller'), (db) => readAddresses({ db }));
    return c.json(output(addressesSchema, found));
  });
  routes.get('/load-control', async (c) => {
    const found = await asUser(deps.db, c.get('caller'), (db) => readLoadControl({ db }));
    return c.json(output(loadControlSchema, found));
  });
  routes.get('/error-cases', async (c) => {
    const days = daysSchema.parse(c.req.query('days'));
    const found = await asUser(deps.db, c.get('caller'), (db) => readErrorCases({ db }, days));
    return c.json(output(errorCasesSchema, found));
  });
  return routes;
}
