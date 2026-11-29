import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { Filters } from '../../../catalog-filter.ts';
import { writeSearchState, type SearchState } from '../model/search-state.ts';

/** Navigation state of the results screen's own address updates; they must not remount it. */
const SYNC = { sync: true };

export function isSyncState(state: unknown): boolean {
  return typeof state === 'object' && state !== null && 'sync' in state;
}

function inAddress(search: string): SearchState {
  const params = new URLSearchParams(search);
  return {
    q: params.get('q') ?? '',
    cat: params.get('cat') ?? '',
    unit: params.get('unit') ?? '',
    all: params.get('all') === '1',
  };
}

/**
 * Keeps q, cat, unit and all in the address (replace, not push), so the search survives a visit
 * to a supplier and the way back (guided search spec, section 5).
 */
export function useAddressSync(filters: Filters, all: boolean): void {
  const search = useLocation().search;
  const navigate = useNavigate();
  const { query, category, unit } = filters;
  useEffect(() => {
    const next = writeSearchState({ q: query, cat: category, unit, all });
    if (next === writeSearchState(inAddress(search))) return;
    void navigate({ search: next }, { replace: true, state: SYNC });
  }, [query, category, unit, all, search, navigate]);
}
