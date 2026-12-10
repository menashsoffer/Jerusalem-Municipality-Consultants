// Parity helpers: an old SQL function runs in a transaction that is rolled back after its
// answer and the rows are read; the route then runs from the same state (server-layer guide,
// section 4). Used by the api-*-parity tests of #339.
import { createHash } from 'node:crypto';

import type { Harness } from './api-support.ts';
import { RANDOM_ID, recording, stable } from './golden-support.ts';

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

/** Rows left behind, as a hash once they are too many to keep in a recording file. */
export function compact(outcome: Outcome): Outcome {
  const rows = JSON.stringify(stable(outcome.left));
  if (rows.length <= 2000) return outcome;
  return { ...outcome, left: [[`sha256:${createHash('sha256').update(rows).digest('hex')}`]] };
}

/** Each select's rows sorted as if their random ids were blank, so the order holds on every run. */
function steady(outcome: Outcome): Outcome {
  const key = (row: string) => row.replace(RANDOM_ID, '');
  const left = outcome.left.map((rows) => rows.toSorted((a, b) => key(a).localeCompare(key(b))));
  return { ...outcome, left };
}

/**
 * A parity() for a domain whose old SQL functions are dropped: old() gives back what the
 * function answered, from golden/<name>.json (recording() in golden-support.ts), numbered in
 * call order; route() still calls the route. Both sides are compared as stable().
 */
export function recorded(name: string, live: ReturnType<typeof parity>) {
  const book = recording(name);
  async function old(
    user: string,
    sql: string,
    ...rest: [args: unknown[], email?: string]
  ): Promise<Outcome> {
    const fn = /public\.(\w+)/u.exec(sql)?.[1] ?? sql;
    const key = `${String(book.next())} ${fn} ${user}`;
    return (await book.was(key, async () =>
      compact(steady(await live.old(user, sql, ...rest))),
    )) as Outcome;
  }
  async function route(...args: Parameters<typeof live.route>): Promise<Outcome> {
    return stable(compact(steady(await live.route(...args)))) as Outcome;
  }
  return { old, route };
}
