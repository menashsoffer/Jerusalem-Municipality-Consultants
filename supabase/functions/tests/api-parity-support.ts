// Parity helpers: an old SQL function runs in a transaction that is rolled back after its
// answer and the rows are read; the route then runs from the same state (server-layer guide,
// section 4). Used by the api-*-parity tests of #339.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

import type { Harness } from './api-support.ts';
import { relativeDates } from './golden-support.ts';

const STATUS_CODE: Record<number, string> = { 400: '22023', 403: '42501', 404: 'P0002' };
const SQL_CODE = /^[0-9A-Z]{5}$/u;
const KEYED = /^(invalid|reason):/u;

export interface Outcome {
  readonly answer: unknown;
  readonly left: string[][];
}

export function parity(h: Harness, tables: string[], prefix = '/supplier-accounts') {
  /** The rows of the given selects, without ids and times, one sorted list per select. */
  async function rows() {
    const read = await Promise.all(tables.map((sql) => h.pg.query(sql)));
    return read.map(({ rows: found }) => found.map((row) => JSON.stringify(row)).sort());
  }

  /** `email` is the sign-in email in the token; it defaults to the harness user's. */
  async function old(
    user: string,
    sql: string,
    ...rest: [args: unknown[], email?: string]
  ): Promise<Outcome> {
    const [args, email = `${user}@example.test`] = rest;
    await h.pg.exec('begin');
    await h.pg.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: user, role: 'authenticated', email }),
    ]);
    await h.pg.exec('savepoint attempt; set local role authenticated');
    let answer: unknown;
    try {
      const { rows: result } = await h.pg.query<{ v: unknown }>(sql, args);
      answer = result[0]?.v ?? 'ok';
      await h.pg.exec('reset role');
    } catch (error) {
      await h.pg.exec('rollback to savepoint attempt');
      const { code, message } = error as { code?: string; message: string };
      answer = KEYED.test(message) ? message : String(code);
    }
    const left = await rows();
    await h.pg.exec('rollback');
    return { answer, left };
  }

  /** `claims` are extra token claims, such as another sign-in email. */
  async function route(
    user: string,
    path: string,
    ...rest: [body?: unknown, claims?: Record<string, unknown>]
  ): Promise<Outcome> {
    const [body, claims = {}] = rest;
    const init = body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) };
    const response = await h.request(`${prefix}${path}`, await h.token(user, claims), init);
    let answer: unknown;
    if (response.status === 204) answer = 'ok';
    else if (response.ok) answer = await response.json();
    else {
      const { message, code } = (await response.json()) as { message: string; code: string };
      const sqlCode = SQL_CODE.test(code) ? code : STATUS_CODE[response.status];
      answer = KEYED.test(message) ? message : sqlCode;
    }
    return { answer, left: await rows() };
  }

  return { old, route };
}

const RECORD = process.env.RECORD_GOLDEN === '1';
// One recording per file, shared by every recorded() of a test file, numbered in call order.
const books = new Map<string, { saved: Record<string, string>; count: number }>();
const RANDOM_ID = /\b[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gu;

// The time of day of a timestamp, which now() makes differ on every run.
const TIME = /(?<=\d{4}-\d{2}-\d{2})[T ]\d{2}:\d{2}:\d{2}(\.\d+)?([+-]\d{2}(:\d{2})?|Z)?/gu;

/**
 * An outcome as text that holds on any run: dates as `day+N`, no time of day, random ids
 * numbered in order. Recording compares the full values, so this only loosens the replay.
 */
function stable(outcome: Outcome): string {
  const ids = new Map<string, string>();
  const text = JSON.stringify(outcome).replace(TIME, '');
  return relativeDates(text).replace(RANDOM_ID, (id) => {
    if (!ids.has(id)) ids.set(id, `id-${String(ids.size + 1)}`);
    return ids.get(id) ?? id;
  });
}

/**
 * A parity() for a domain whose old SQL functions are dropped: old() gives back what the
 * function answered, from golden/<name>.json, recorded while the route and the function
 * still agreed. Both sides are compared as stable(), so a recording holds on any day and run.
 * RECORD_GOLDEN=1 runs the function and writes the file; that is only for moving a domain off
 * its old functions, never to make a failing test pass.
 */
export function recorded(name: string, live: ReturnType<typeof parity>) {
  const file = new URL(`./golden/${name}.json`, import.meta.url);
  const book = books.get(name) ?? {
    saved: (RECORD ? {} : JSON.parse(readFileSync(file, 'utf8'))) as Record<string, string>,
    count: 0,
  };
  books.set(name, book);
  const { saved } = book;
  async function old(
    user: string,
    sql: string,
    ...rest: [args: unknown[], email?: string]
  ): Promise<Outcome> {
    book.count += 1;
    const key = `${String(book.count)} ${/public\.(\w+)/u.exec(sql)?.[1] ?? sql} ${user}`;
    if (RECORD) {
      saved[key] = stable(await live.old(user, sql, ...rest));
      writeFileSync(file, `${JSON.stringify(saved, null, 2)}\n`);
    }
    const answer = saved[key];
    assert.ok(answer !== undefined, `nothing recorded for ${key}`);
    return JSON.parse(answer) as Outcome;
  }
  async function route(...args: Parameters<typeof live.route>): Promise<Outcome> {
    return JSON.parse(stable(await live.route(...args))) as Outcome;
  }
  return { old, route };
}
