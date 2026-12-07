import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Expected answers of routes whose old SQL functions were dropped (#455, #456). Each answer
// was recorded while the parity tests still showed the route and the old function agreeing,
// so a recording is what the old function answered. Dates are kept as days from today, so a
// recording holds on any day. Never re-record to make a test pass: fix the route instead.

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
