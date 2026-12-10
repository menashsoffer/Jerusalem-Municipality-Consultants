import type { Db } from '../../server/db.ts';
import { recordTelemetry, recordUsage, usageSummary } from './queries.ts';
import type { Events, Summary } from './schemas.ts';

// The usage dashboard and the site's usage and error reports (moved from usage_summary,
// record_usage_events and record_web_telemetry).

export interface Context {
  readonly db: Db;
}

export function summary({ db }: Context, input: Summary): Promise<unknown> {
  return usageSummary(db, {
    from: input.from_day,
    to: input.to_day,
    role: input.only_role ?? null,
  });
}

export const usageEvents = ({ db }: Context, input: Events) => recordUsage(db, input.events);
export const telemetry = ({ db }: Context, input: Events) => recordTelemetry(db, input.events);
