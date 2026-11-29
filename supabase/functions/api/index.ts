import { Kysely } from 'kysely';
import postgres from 'postgres';

import { createApp } from './app.ts';
import { projectKeys, verifier } from './server/auth.ts';
import type { Database } from './server/database.ts';
import { apiEnv } from './server/env.ts';
import { postgresDialect } from './server/postgres.ts';

// Entry point in the Edge Runtime. Supavisor's transaction mode shares few connections
// between many requests; it does not support prepared statements (server-layer guide, 8).

declare const Deno: {
  serve: (handler: (request: Request) => Response | Promise<Response>) => void;
  env: { get: (name: string) => string | undefined };
};

const MAX_CONNECTIONS = 3;

function start(): (request: Request) => Response | Promise<Response> {
  const env = apiEnv((name) => Deno.env.get(name));
  if (!env) return () => Response.json({ code: 'unavailable', message: 'system' }, { status: 503 });
  // onread: the local Edge Runtime's node:net lacks the shared read buffer it needs.
  const options = { prepare: false, max: MAX_CONNECTIONS, idle_timeout: 20, onread: false };
  const client = postgres(env.dbUrl, options);
  const app = createApp({
    db: new Kysely<Database>({ dialect: postgresDialect(client) }),
    verify: verifier({ keys: projectKeys(env.url), issuer: env.issuer }),
    now: () => new Date().toISOString(),
    log: (entry) => {
      console.error(JSON.stringify(entry));
    },
  });
  return (request) => app.fetch(request);
}

if (typeof Deno !== 'undefined') Deno.serve(start());
