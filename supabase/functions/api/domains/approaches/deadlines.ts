// Dates as YYYY-MM-DD strings, which compare correctly as text. Pure, so the service and the
// tests share them; "today" always comes from the database, the same clock that seals.

const DAY_MS = 86_400_000;
const LONGEST_DAYS = 90;

/** A real calendar day in YYYY-MM-DD form. */
export function realDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * A deadline from tomorrow up to 90 days ahead, and later than `after` when one is given.
 * Empty means none; anything else that is not such a day is refused.
 */
export function deadlineOk(value: string, today: string, after: string | null): boolean {
  if (!realDay(value)) return false;
  if (value <= today || value > addDays(today, LONGEST_DAYS)) return false;
  return after === null || value > after;
}

/** An answer with a deadline is sealed until the day after it. */
export const isSealed = (respondBy: string | null, today: string) =>
  respondBy !== null && today <= respondBy;
