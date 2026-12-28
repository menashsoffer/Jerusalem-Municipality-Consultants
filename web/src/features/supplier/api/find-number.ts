import { z } from 'zod';
import { REQUEST_TIMEOUT_MS } from '../../../data/client.ts';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../../../data/environment.ts';
import { freshToken } from '../../../data/rpc.ts';

const answerSchema = z.object({
  candidates: z.array(z.unknown()),
  sources: z.record(z.string(), z.string()),
});

export interface Found {
  /** Numbers waiting for a person's decision, from this search and earlier ones. */
  waiting: number;
  /** A registry did not answer, so "none found" is not the whole picture. */
  partial: boolean;
}

/**
 * Searches the Companies Registrar and GuideStar by the supplier's names. What is found is
 * stored as candidates only; a number joins the supplier when a person accepts it. Null when
 * the search could not run.
 */
export async function findNumber(
  supplierId: string,
  fetcher: typeof fetch = fetch,
): Promise<Found | null> {
  try {
    const response = await fetcher(`${SUPABASE_URL}/functions/v1/supplier-identifiers`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${await freshToken()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ supplier_id: supplierId }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const { candidates, sources } = answerSchema.parse(await response.json());
    return {
      waiting: candidates.length,
      partial: Object.values(sources).some((state) => state !== 'ok'),
    };
  } catch {
    return null;
  }
}
