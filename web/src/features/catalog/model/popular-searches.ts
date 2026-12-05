import { z } from 'zod';
import { api } from '../../../data/api.ts';

export const POPULAR_LIMIT = 4;

// Only the part of the home overview the catalog needs; the rest is ignored.
const overviewSchema = z.object({
  popular_searches: z.array(z.object({ term: z.string() })).optional(),
});

/** Up to four popular search terms from the home overview; empty when the call fails. */
export async function loadPopularSearches(): Promise<string[]> {
  try {
    const home = await api({ path: 'overview/home', body: null }, overviewSchema);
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
    api({ path: 'overview/search', body: { query } }, z.null()).catch(() => undefined);
  } catch {
    // A failing count must never block the search.
  }
}
