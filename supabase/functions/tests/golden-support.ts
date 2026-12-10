import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

// Expected answers of routes whose old SQL functions were dropped (#455, #456). Each answer
// was recorded while the parity tests still showed the route and the old function agreeing,
// so a recording is what the old function answered. Dates are kept as days from today. A
// recording() also keeps the day it was made, and its test replays on that day (replayDay()):
// a date the fixtures fix (2026-01-01) is a different number of days away on every other day.
// Never re-record to make a test pass: fix the route instead.

const DAY_MS = 86_400_000;
const DATE = /\b\d{4}-\d{2}-\d{2}\b/gu;

/** Today, or a day from today, as YYYY-MM-DD in Israel. */
export function israelDay(offset = 0): string {
  return new Date(Date.now() + offset * DAY_MS).toLocaleDateString('sv-SE', {
    timeZone: 'Asia/Jerusalem',
  });
}

/** Real dates become `day+N`; a date that does not exist (2026-02-30) stays as written. */
export function relativeDates(text: string): string {
  const today = Date.parse(israelDay());
  return text.replace(DATE, (date) => {
    const at = Date.parse(date);
    if (Number.isNaN(at) || new Date(at).toISOString().slice(0, 10) !== date) return date;
    const offset = Math.round((at - today) / DAY_MS);
    return `day${offset < 0 ? '' : '+'}${String(offset)}`;
  });
}

export interface Golden {
  /** Fails unless `actual` is the answer recorded under `key`. */
  check(key: string, actual: string): void;
}

export function golden(name: string): Golden {
  const file = new URL(`./golden/${name}.json`, import.meta.url);
  const saved = JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>;
  return {
    check(key, actual) {
      assert.ok(key in saved, `nothing recorded for ${key}`);
      assert.equal(relativeDates(actual), saved[key], key);
    },
  };
}

const RECORD = process.env.RECORD_GOLDEN === '1';
const DAY_KEY = '(recorded on)';
let replaying: string | undefined;

/**
 * Runs this test process at midday of the day golden/<name>.json was recorded: the
 * clock moves for Date and so for the database. Call it at the top of the test file, before
 * any database exists. Recording (RECORD_GOLDEN=1) runs on the real day.
 */
export function replayDay(name: string): void {
  if (RECORD) return;
  const file = new URL(`./golden/${name}.json`, import.meta.url);
  const day = (JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>)[DAY_KEY];
  assert.ok(typeof day === 'string', `${name}.json does not say the day it was recorded on`);
  if (replaying === day) return;
  assert.equal(replaying, undefined, `one test file replays recordings of two days`);
  replaying = day;
  // Midday of that day, then running on: Israel and UTC (the database's clock) share the date
  // then, which they do not for two hours each night (#492).
  const RealDate = Date;
  const started = RealDate.now();
  const midday = Date.parse(`${day}T10:00:00Z`);
  const now = () => midday + (RealDate.now() - started);
  globalThis.Date = new Proxy(RealDate, {
    construct: (target, args) =>
      Reflect.construct(target, args.length > 0 ? args : [now()]) as object,
    apply: () => new RealDate(now()).toString(),
    get: (target, key) => (key === 'now' ? now : (Reflect.get(target, key) as unknown)),
  });
}
export const RANDOM_ID =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gu;
// The time of day of a timestamp, which now() makes differ on every run.
const TIME = /(?<=\d{4}-\d{2}-\d{2})[T ]\d{2}:\d{2}:\d{2}(\.\d+)?([+-]\d{2}(:\d{2})?|Z)?/gu;

/** Object keys in order, so ids are numbered the same whatever order the keys came in. */
function sortedKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortedKeys);
  if (value === null || typeof value !== 'object') return value;
  const entries = Object.entries(value).sort(([a], [b]) => a.localeCompare(b));
  return Object.fromEntries(entries.map(([key, item]) => [key, sortedKeys(item)]));
}

/**
 * A value as it holds on any run: keys sorted, dates as `day+N`, no time of day, random ids
 * numbered in order. Recording compares the full values first, so this only loosens the replay.
 */
export function stable(value: unknown): unknown {
  const ids = new Map<string, string>();
  const text = relativeDates(JSON.stringify(sortedKeys(value)).replace(TIME, ''));
  return JSON.parse(
    text.replace(RANDOM_ID, (id) => {
      if (!ids.has(id)) ids.set(id, `id-${String(ids.size + 1)}`);
      return ids.get(id) ?? id;
    }),
  );
}

/**
 * Ids made in a recorded test, the same on every run: a random id in a recording's key or row
 * order would match nothing the next time. `prefix` is eight hex digits no fixture uses.
 */
export function steadyIds(prefix: string): () => string {
  let count = 0;
  return () => `${prefix}-0000-4000-8000-${String((count += 1)).padStart(12, '0')}`;
}

// One book per golden file, shared by every recording() of it in a test file.
const books = new Map<string, { saved: Record<string, unknown>; count: number }>();

/**
 * What a dropped SQL function answered, kept in golden/<name>.json. was(key, live) gives back
 * the stable() answer recorded under key. RECORD_GOLDEN=1 runs live() and records it, which
 * is only for moving a domain off its old functions while they still exist, never to make a
 * failing test pass. next() numbers calls that have no name of their own.
 */
export function recording(name: string) {
  const file = new URL(`./golden/${name}.json`, import.meta.url);
  const book = books.get(name) ?? {
    saved: (RECORD ? { [DAY_KEY]: israelDay() } : JSON.parse(readFileSync(file, 'utf8'))) as Record<
      string,
      unknown
    >,
    count: 0,
  };
  books.set(name, book);
  if (!RECORD) assert.equal(israelDay(), book.saved[DAY_KEY], `replayDay('${name}') first`);
  return {
    next: () => (book.count += 1),
    async was(key: string, live: () => Promise<unknown>): Promise<unknown> {
      if (RECORD) {
        assert.ok(!(key in book.saved), `recorded twice: ${key}`);
        book.saved[key] = stable(await live());
        writeFileSync(file, `${JSON.stringify(book.saved, null, 2)}\n`);
      }
      assert.ok(key in book.saved, `nothing recorded for ${key}`);
      return book.saved[key];
    },
  };
}
