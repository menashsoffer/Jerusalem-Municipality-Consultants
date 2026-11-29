import { useLocation } from 'react-router';
import type { CatalogState } from '../../../data/snapshot.ts';
import { countByCategory } from '../model/counts.ts';
import { emptyFilters } from '../model/filters.ts';
import { linkedFilters } from '../model/saved-filters.ts';
import { readSearchState } from '../model/search-state.ts';
import { CatalogResults } from './catalog-results.tsx';
import { GuidedStart } from './guided-start.tsx';

interface Props {
  state: CatalogState;
  today: string;
}

/** The opening screen when the address holds no search, the results otherwise. */
export function CatalogBrowser({ state, today }: Props) {
  const location = useLocation();
  const known = {
    categoryIds: countByCategory(state.suppliers).map((entry) => entry.key),
    unitIds: state.suppliers.flatMap((s) => s.memberships.flatMap((m) => m.unitId ?? [])),
  };
  const search = readSearchState(location.search, known);
  const handedOver = linkedFilters(location.state, emptyFilters(today)) !== null;
  const searching = search.q !== '' || search.cat !== '' || search.unit !== '' || search.all;
  if (!searching && !handedOver) return <GuidedStart state={state} today={today} />;
  return <CatalogResults key={location.key} state={state} today={today} />;
}
