// The threshold in force today. The amounts change on the 16th of every month, so the
// assistant reads them from the table instead of the help pack, where they would go stale.
import type { Covers } from './coverage.ts';
import type { ToolDefinition } from './tools.ts';
import type { ReadRequest } from './tools-read.ts';

// Reads the thresholds table directly (RLS), with no rpc or api route.
export const THRESHOLD_COVERS: Covers = { current_threshold: { rpc: [], api: [] } };

export const THRESHOLD_TOOL: ToolDefinition = {
  name: 'current_threshold',
  description:
    'Returns the tender thresholds in force today {valid_from, valid_until, is_official, ' +
    'routes}: each route with the highest amount it covers, in shekels. Use it for every ' +
    'question about an amount or about which procedure fits an amount.',
  input_schema: { type: 'object', properties: {} },
};

export const THRESHOLD_READ: ReadRequest = {
  path:
    'thresholds?select=valid_from,valid_until,no_tender_max,zuta4_max,zuta6_max,is_official' +
    '&order=valid_from.desc&limit=6',
  body: null,
  method: 'GET',
};

const PAGE = '#/thresholds';

interface Row {
  readonly valid_from: string;
  readonly valid_until: string | null;
  readonly no_tender_max: number;
  readonly zuta4_max: number;
  readonly zuta6_max: number;
  readonly is_official: boolean;
}

/** Today in Israel, as YYYY-MM-DD. */
export function israelToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
}

/** The row covering today with its routes, or a note that no row does. */
export function currentThreshold(data: unknown, today: string) {
  const rows = Array.isArray(data) ? (data as Row[]) : [];
  const row = rows.find(
    (r) => r.valid_from <= today && (r.valid_until === null || r.valid_until >= today),
  );
  if (!row) return { missing: 'אין סף מאושר שמכסה את היום', page: PAGE };
  return {
    valid_from: row.valid_from,
    valid_until: row.valid_until,
    is_official: row.is_official,
    routes: [
      { route: 'ללא מכרז', up_to: row.no_tender_max },
      { route: 'מכרז זוטא, 4 פניות', up_to: row.zuta4_max },
      { route: 'מכרז זוטא, 6 פניות', up_to: row.zuta6_max },
      { route: 'מכרז פומבי', above: row.zuta6_max },
    ],
    page: PAGE,
  };
}
