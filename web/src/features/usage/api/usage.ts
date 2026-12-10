// The admin usage dashboard reads one summary route (usage-analytics-spec-he.md 4.3).
import { api } from '../../../data/api.ts';
import { z } from '../../../data/zod.ts';
import { israelToday } from '../../../lib/dates.ts';
import { rangeOf, type Range } from '../model/range.ts';

const count = z.coerce.number().int().nonnegative();
const sum = count.nullable().transform((value) => value ?? 0);
const summarySchema = z.object({
  days: z.array(z.object({ day: z.string(), role: z.string(), visitors: count, visits: count })),
  screens: z.array(z.object({ screen: z.string(), views: sum, exits: sum, total_ms: sum })),
  actions: z.array(z.object({ screen: z.string(), action: z.string(), count })),
  steps: z.array(z.object({ screen: z.string(), step: count, visits: count })),
  visit_ms: count,
  ended_visits: count,
});
export type UsageSummary = z.infer<typeof summarySchema>;
export interface UsageData {
  range: Range;
  summary: UsageSummary;
}

export async function loadUsage({ request }: { request: Request }): Promise<UsageData> {
  const range = rangeOf(new URL(request.url).searchParams, israelToday());
  const body = { from_day: range.from, to_day: range.to, only_role: range.role };
  const summary = await api({ path: 'usage/summary', body }, summarySchema);
  return { range, summary };
}
