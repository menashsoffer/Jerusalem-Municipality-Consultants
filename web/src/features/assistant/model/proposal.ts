// An action "מנש" proposed (supabase/functions/_shared/assistant/proposals.ts). The bot never
// runs it: the chat shows it as a card and only the user's click sends it through the site API.
// Checked by hand, not with zod: the chat is on the first screen and zod would weigh it down.

export interface Proposal {
  action: 'supplier_status';
  params: { supplier: string; active: boolean; reason: string };
  summary: string;
}

// Any 8-4-4-4-12 hex id, as the function checks it; seed ids are not version-4 uuids.
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

const text = (value: unknown, min: number, max: number): value is string =>
  typeof value === 'string' && value.trim().length >= min && value.length <= max;

function readParams(value: unknown): Proposal['params'] | null {
  const params = record(value);
  if (!params) return null;
  const { supplier, active, reason } = params;
  if (typeof supplier !== 'string' || !ID.test(supplier)) return null;
  if (typeof active !== 'boolean' || !text(reason, 2, 500)) return null;
  return { supplier, active, reason: reason.trim() };
}

function readOne(value: unknown): Proposal | null {
  const item = record(value);
  if (item?.action !== 'supplier_status' || !text(item.summary, 1, 600)) return null;
  const params = readParams(item.params);
  return params ? { action: 'supplier_status', params, summary: item.summary } : null;
}

/** The well-formed proposals in a reply; anything else is dropped, never run. */
export function readProposals(value: unknown): Proposal[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const proposal = readOne(item);
    return proposal ? [proposal] : [];
  });
}
