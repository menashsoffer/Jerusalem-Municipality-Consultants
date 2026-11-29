import {
  PostgresDialect,
  type PostgresPool,
  type PostgresPoolClient,
  type PostgresQueryResult,
} from 'kysely';
import type { Sql } from 'postgres';

// Kysely's Postgres dialect over the `postgres` driver. Kysely asks for a pool of clients;
// each client here is one reserved connection, so a transaction stays on one connection.
// Kysely never streams on this path, so the cursor form of `query` is not provided.

type Command = PostgresQueryResult<unknown>['command'];

async function connect(client: Sql): Promise<PostgresPoolClient> {
  const reserved = await client.reserve();
  const query = async (text: string, parameters: readonly unknown[]) => {
    const result = await reserved.unsafe(text, parameters as never[]);
    return { command: result.command as Command, rowCount: result.count, rows: [...result] };
  };
  const release = () => {
    reserved.release();
  };
  return { query, release } as unknown as PostgresPoolClient;
}

export function postgresPool(client: Sql): PostgresPool {
  return { options: {}, connect: () => connect(client), end: () => client.end() };
}

export function postgresDialect(client: Sql): PostgresDialect {
  return new PostgresDialect({ pool: postgresPool(client) });
}
