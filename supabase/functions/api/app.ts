import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';

import { accessRoutes } from './domains/access/routes.ts';
import { adminQueueRoutes } from './domains/admin-queues/routes.ts';
import { approachRoutes } from './domains/approaches/routes.ts';
import { catalogRoutes } from './domains/catalog/routes.ts';
import { engagementRoutes } from './domains/engagements/routes.ts';
import { guideRoutes } from './domains/guide/routes.ts';
import { identifierRoutes } from './domains/identifiers/routes.ts';
import { importRoutes } from './domains/imports/routes.ts';
import { meRoutes } from './domains/me/routes.ts';
import { portalRoutes } from './domains/portal/routes.ts';
import { registryRoutes } from './domains/registries/routes.ts';
import { supplierAccountRoutes } from './domains/supplier-accounts/routes.ts';
import { overviewRoutes } from './domains/overview/routes.ts';
import { supplierRoutes } from './domains/suppliers/routes.ts';
import { usageRoutes } from './domains/usage/routes.ts';
import { bearer } from './server/auth.ts';
import type { ApiEnv, AppDeps } from './server/context.ts';
import { toFailure } from './server/errors.ts';

// The api function: one router for the site's server calls (decision 0007).
// Supabase hands the function its path with the function name, hence the /api base.

const MAX_BODY_BYTES = 100 * 1024;
const MAX_IMPORT_BYTES = 16 * 1024 * 1024; // the staged rows may weigh 15 MB (stage_excel_import)

function guarded(deps: AppDeps): Hono<ApiEnv> {
  const app = new Hono<ApiEnv>().basePath('/api');
  // The site sends a bearer token and no cookies, so any origin gains nothing the token
  // does not already grant (same policy as _shared/http/respond.ts).
  app.use(cors({ origin: '*', allowHeaders: ['authorization', 'apikey', 'content-type'] }));
  app.use(async (c, next) => {
    const requestId = crypto.randomUUID();
    c.set('requestId', requestId);
    await next();
    c.header('x-request-id', requestId);
  });
  // An Excel import sends up to 5000 rows at once, so its routes get a larger limit.
  const small = bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => c.json(refused(413), 413) });
  const large = bodyLimit({ maxSize: MAX_IMPORT_BYTES, onError: (c) => c.json(refused(413), 413) });
  app.use((c, next) => (c.req.path.startsWith('/api/imports/') ? large : small)(c, next));
  // No route is open without a signed-in user (server-layer guide, rule 2).
  app.use(async (c, next) => {
    const token = bearer(c.req.header('authorization'));
    const caller = token ? await deps.verify(token) : null;
    if (!caller) return c.json({ code: 'unauthorized', message: 'Sign in required' }, 401);
    c.set('caller', caller);
    await next();
    return undefined;
  });
  return app;
}

function refused(status: number) {
  return { code: String(status), message: 'Request refused' };
}

export type { ApiEnv, AppDeps };

export function createApp(deps: AppDeps): Hono<ApiEnv> {
  const app = guarded(deps);
  app.route('/me', meRoutes(deps));
  app.route('/access', accessRoutes(deps));
  app.route('/engagements', engagementRoutes(deps));
  app.route('/approaches', approachRoutes(deps));
  app.route('/suppliers', supplierRoutes(deps));
  app.route('/supplier-accounts', supplierAccountRoutes(deps));
  app.route('/admin-queues', adminQueueRoutes(deps));
  app.route('/overview', overviewRoutes(deps));
  app.route('/portal', portalRoutes(deps));
  app.route('/registries', registryRoutes(deps));
  app.route('/imports', importRoutes(deps));
  app.route('/catalog', catalogRoutes(deps));
  app.route('/identifiers', identifierRoutes(deps));
  app.route('/usage', usageRoutes(deps));
  app.route('/guide', guideRoutes(deps));
  app.notFound((c) => c.json({ code: 'not_found', message: 'Not found' }, 404));
  app.onError((error, c) => {
    const failure = toFailure(error);
    deps.log?.({ requestId: c.get('requestId'), status: failure.status, code: failure.code });
    return c.json({ code: failure.code, message: failure.message }, failure.status as 400);
  });
  return app;
}
