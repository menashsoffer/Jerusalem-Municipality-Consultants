import type { ColumnType } from 'kysely';

import type { PublicSchema } from './database.types.ts';

// Kysely's view of the public schema, built from the types generated from the migrations
// (`npm run types:db`). There is no second schema to keep in step.

type Columns<T> = T extends { Row: infer R; Insert: infer I; Update: infer U }
  ? {
      [K in keyof R]: ColumnType<
        R[K],
        K extends keyof I ? I[K] : never,
        K extends keyof U ? U[K] : never
      >;
    }
  : T extends { Row: infer R }
    ? { [K in keyof R]: ColumnType<R[K], never, never> }
    : never;

export type Database = { [T in keyof PublicSchema]: Columns<PublicSchema[T]> };
