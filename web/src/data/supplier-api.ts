// The supplier page's calls to the api function. Loaded on first use, so zod stays out of the
// first bundle (documentation/react-guide-he.md, section 6).
import { api, type ApiDeps } from './api.ts';
import { z } from './zod.ts';

/** The supplier page's own rows; supplierDetail checks each field. */
export function fetchDetail(supplierId: string, deps: ApiDeps = {}): Promise<unknown> {
  return api({ path: 'suppliers/detail', body: { supplier: supplierId } }, z.unknown(), deps);
}

const savedSchema = z.object({ supplier: z.string() });

/** Adds a supplier (chosen or new) to a pool; answers the supplier's id. */
export async function saveMembership(payload: Record<string, string>): Promise<string> {
  const call = { path: 'suppliers/save-membership' as const, body: payload };
  return (await api(call, savedSchema)).supplier;
}
