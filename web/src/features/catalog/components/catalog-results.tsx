import { useDeferredValue, useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { LogoDots } from '../../../ui/logo-dots.tsx';
import { StatusMessage } from '../../../ui/status-message.tsx';
import { filterCatalog } from '../../../catalog-filter.ts';
import type { CatalogState } from '../../../data/snapshot.ts';
import {
  emptyFilters,
  reconcile,
  changeFilter,
  optionsFor,
  fallbackFilters,
} from '../model/filters.ts';
import {
  addressQuery,
  linkedFilters,
  restoreFilters,
  saveFilters,
} from '../model/saved-filters.ts';
import { countSet, MORE, PRIMARY } from '../model/filter-groups.ts';
import { FilterControls } from './filter-controls.tsx';
import { MoreFilters } from './more-filters.tsx';
import { SearchPanel } from './search-panel.tsx';
import { Results } from './results.tsx';
import { isSyncState, useAddressSync } from './use-address-sync.ts';
import type { FallbackContext } from './no-results.tsx';
import type { Supplier } from '../../../catalog-model.ts';
import type { Filters } from '../../../catalog-filter.ts';
import answers from './answers.module.css';
interface Props {
  state: CatalogState;
  today: string;
}
/** The search survives a visit to a supplier and the way back (supplier page spec, section 3). */
function useSavedFilters(today: string) {
  const location = useLocation();
  const key = location.key;
  const given: unknown = isSyncState(location.state) ? null : location.state;
  const linked: unknown = given ?? addressQuery(location.search);
  const state = useState(() => {
    const fresh = emptyFilters(today);
    return restoreFilters(key, fresh) ?? linkedFilters(linked, fresh) ?? fresh;
  });
  const [filters] = state;
  useEffect(() => {
    saveFilters(key, filters);
  }, [key, filters]);
  return state;
}

/** A quiet note while the catalog checks for newer data in the background. */
function RefreshStatus({ refreshing }: { refreshing: boolean }) {
  return (
    <StatusMessage>
      {refreshing && (
        <>
          <LogoDots size="small" />
          בודק עדכונים והרשאות…
        </>
      )}
    </StatusMessage>
  );
}

/** The search as the guided-search model sees it, and how a new one changes the filters. */
function fallbackFor(
  suppliers: Supplier[],
  current: Filters,
  setFilters: (filters: Filters) => void,
): FallbackContext {
  return {
    search: { q: current.query, cat: current.category, unit: current.unit, all: false },
    all: suppliers,
    categories: optionsFor(suppliers, current).category.map((c) => ({
      id: c.value,
      name: c.label,
    })),
    apply: (next) => {
      setFilters(fallbackFilters(current.today, next));
    },
  };
}

/** The category and the unit are answers (pills), so they do not count as detailed filters. */
const DETAILED = [...PRIMARY, ...MORE].filter((key) => key !== 'category' && key !== 'unit');

function countText(count: number): string {
  if (count === 0) return 'אין ספקים מתאימים';
  return count === 1 ? 'ספק אחד מתאים' : `${count.toLocaleString('he-IL')} ספקים מתאימים`;
}

export function CatalogResults({ state, today }: Props) {
  const [filters, setFilters] = useSavedFilters(today);
  const search = useLocation().search;
  const [all, setAll] = useState(() => new URLSearchParams(search).get('all') === '1');
  const current = reconcile(filters, state.suppliers),
    query = useDeferredValue(filters.query);
  useAddressSync(current, all);
  const matches = filterCatalog(state.suppliers, { ...current, query });
  const setQuery = (text: string) => {
    // An emptied box keeps the results instead of jumping back to the opening screen.
    if (!text && !current.category && !current.unit) setAll(true);
    setFilters({ ...current, query: text });
  };
  return (
    <>
      <RefreshStatus refreshing={state.refreshing} />
      <SearchPanel
        filters={current}
        suppliers={state.suppliers}
        setFilters={setFilters}
        setQuery={setQuery}
      />
      <MoreFilters count={countSet(current, DETAILED, true)}>
        <FilterControls
          filters={current}
          suppliers={state.suppliers}
          change={(key, value) => {
            setFilters(changeFilter(current, { key, value }, state.suppliers));
          }}
          replace={setFilters}
          count={matches.length}
        />
      </MoreFilters>
      <div className={answers.live}>
        <StatusMessage>{countText(matches.length)}</StatusMessage>
      </div>
      <div aria-busy={query !== filters.query}>
        <Results
          key={`${state.version}:${JSON.stringify({ ...current, query })}`}
          suppliers={matches}
          today={today}
          reset={() => {
            setAll(true);
            setFilters(emptyFilters(today));
          }}
          fallback={fallbackFor(state.suppliers, { ...current, query }, setFilters)}
        />
      </div>
    </>
  );
}
