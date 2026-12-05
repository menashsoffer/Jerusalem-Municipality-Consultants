// Deciding a supplier identifier candidate, shared by the identifiers screen and the assistant's
// proposal card so both make the same call (the later move behind the api function changes here).
import { rows, rpc } from './rpc.ts';
import { z } from './zod.ts';

/** Runs the database function as the caller; it refuses anyone who may not decide. */
export async function decideIdentifier(candidate: string, accept: boolean): Promise<void> {
  await rpc('decide_identifier_candidate', { candidate, accept }, z.string().nullable());
}

/** A request for saveAndRefresh. */
export const decideIdentifierRequest = (candidate: string, accept: boolean) => async () => {
  await decideIdentifier(candidate, accept);
  return '';
};

const factsSchema = z.array(
  z.object({
    id: z.string(),
    supplier_id: z.string(),
    scheme: z.string(),
    value: z.string(),
  }),
);

export interface CandidateFacts {
  supplierId: string;
  scheme: string;
  value: string;
}

/** The pending candidate as the signed-in user may read it, or null when there is none. */
export async function loadCandidateFacts(id: string): Promise<CandidateFacts | null> {
  const found = await rows(
    'identifier_candidates',
    { id: `eq.${id}`, status: 'eq.pending' },
    factsSchema,
  );
  const [first] = found;
  return first ? { supplierId: first.supplier_id, scheme: first.scheme, value: first.value } : null;
}
