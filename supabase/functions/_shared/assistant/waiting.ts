// "What waits for me?": the counters the home page shows this caller, each with its site page.
// Built from the api routes overview/admin and overview/home as the caller, so only counters
// the server gives this caller appear; a counter the caller does not get is left out, never
// shown as zero.
import type { Covers } from './coverage.ts';
import type { ToolDefinition } from './tools.ts';

/** The server calls waiting_for_me reads. */
export const WAITING_COVERS: Covers = {
  waiting_for_me: { rpc: [], api: ['overview/admin', 'overview/home'] },
};

export const WAITING_TOOL: ToolDefinition = {
  name: 'waiting_for_me',
  description:
    'Returns what waits for the caller: each pending counter the caller may handle and the ' +
    "caller's open requests, each {key, count, page}.",
  input_schema: { type: 'object', properties: {} },
};

export interface WaitingItem {
  readonly key: string;
  readonly count: number;
  readonly page: string;
}

// The site page of each counter, in the order the home page lists them.
const PAGES: readonly (readonly [string, string])[] = [
  ['requests_to_award', '#/engagement'],
  ['my_open_requests', '#/engagement'],
  ['users_pending', '#/users'],
  ['identifiers_pending', '#/identifiers'],
  ['kind_suggestions_pending', '#/identifiers'],
  ['categories_pending', '#/categories'],
  ['thresholds_pending', '#/thresholds'],
  ['addresses_not_found', '#/addresses'],
  ['supplier_links_pending', '#/supplier-links'],
];

function counters(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** The waiting items from the two overviews; keys missing from both are left out. */
export function waitingItems(admin: unknown, home: unknown): WaitingItem[] {
  const all = { ...counters(home), ...counters(admin) };
  return PAGES.flatMap(([key, page]) => {
    const count = all[key];
    return Number.isInteger(count) && (count as number) >= 0
      ? [{ key, count: count as number, page }]
      : [];
  });
}
