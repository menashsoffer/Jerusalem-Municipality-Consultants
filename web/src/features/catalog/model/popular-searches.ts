import { z } from 'zod';
import { rpc } from '../../../data/rpc.ts';

export const POPULAR_LIMIT = 4;

// Only the part of home_overview the catalog needs; the rest is ignored.
const overviewSchema = z.object({
  popular_searches: z.array(z.object({ term: z.string() })).optional(),
});

/** Up to four popular search terms from home_overview; empty when the call fails. */
export async function loadPopularSearches(): Promise<string[]> {
  try {
    const home = await rpc('home_overview', {}, overviewSchema);
    return (home.popular_searches ?? [])
      .map((item) => item.term.trim())
      .filter((term) => term !== '')
      .slice(0, POPULAR_LIMIT);
  } catch {
    return [];
  }
}

/** Counts a typed search for the popular list; skips empty terms and never throws. */
export function recordSearch(term: string): void {
  const query = term.trim();
  if (!query) return;
  try {
    rpc('record_search', { query }, z.null()).catch(() => undefined);
  } catch {
    // A failing count must never block the search.
  }
}
