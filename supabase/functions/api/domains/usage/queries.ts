import { sql } from 'kysely';

import type { Db } from '../../server/db.ts';

// Usage counts and telemetry are written to tables the caller has no policy for, so the
// private functions run as their owner and check the caller themselves.

export async function usageSummary(
  db: Db,
  range: {
    readonly from: string;
    readonly to: string;
    readonly role: string | null;
  },
): Promise<unknown> {
  const result = await sql<{ v: unknown }>`
    select private.usage_summary(${range.from}::date, ${range.to}::date, ${range.role}) as v`.execute(
    db,
  );
  return result.rows[0]?.v;
}

export async function recordUsage(db: Db, events: readonly unknown[]): Promise<void> {
  await sql`select private.record_usage_events(${JSON.stringify(events)}::text::jsonb)`.execute(db);
}

export async function recordTelemetry(db: Db, events: readonly unknown[]): Promise<void> {
  await sql`select private.record_web_telemetry(${JSON.stringify(events)}::text::jsonb)`.execute(
    db,
  );
}
