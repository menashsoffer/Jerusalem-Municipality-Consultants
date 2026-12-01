import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { filterCatalog } from '../../../catalog-filter.ts';
import type { CatalogState } from '../../../data/snapshot.ts';
import { Button } from '../../../ui/button.tsx';
import { countByCategory, type CountEntry } from '../model/counts.ts';
import { categoryColor } from '../model/category-colors.ts';
import { emptyFilters } from '../model/filters.ts';
import { rankCategories, TOP_CATEGORIES } from '../model/guided-options.ts';
import { EMPTY_SEARCH_STATE, writeSearchState } from '../model/search-state.ts';
import type { SearchState } from '../model/search-state.ts';
import type { SuggestionCategory } from '../model/suggestions.ts';
import { GuidedBox, type GuidedPick } from './guided-box.tsx';
import { recordSearch } from '../model/popular-searches.ts';
import { PopularSearches } from './popular-searches.tsx';
import styles from './guided.module.css';

interface Props {
  state: CatalogState;
  today: string;
}

function suggestionCategories(state: CatalogState): SuggestionCategory[] {
  return (state.catalog?.categories ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    parentId: c.parent_id,
    synonyms: [],
  }));
}

type Go = (next: Partial<SearchState>) => void;

function useGo(): Go {
  const navigate = useNavigate();
  return (next) => {
    void navigate({ search: writeSearchState({ ...EMPTY_SEARCH_STATE, ...next }) });
  };
}

function CategoryButtons({ entries, go }: { entries: CountEntry[]; go: Go }) {
  return (
    <ul className={styles.cats}>
      {entries.map((entry, rank) => (
        <li key={entry.key}>
          <Button
            variant="plain"
            className={styles.cat}
            aria-label={`${entry.label}, ${String(entry.count)} ספקים`}
            onClick={() => {
              go({ cat: entry.key });
            }}
          >
            <span
              aria-hidden="true"
              className={styles.dot}
              style={{ backgroundColor: categoryColor(rank) }}
            />
            <span>{entry.label}</span>
            <bdi className={styles.count}>{entry.count}</bdi>
          </Button>
        </li>
      ))}
    </ul>
  );
}

function useStartData(state: CatalogState, today: string) {
  const categories = useMemo(() => suggestionCategories(state), [state]);
  const ranked = useMemo(() => rankCategories(countByCategory(state.suppliers)), [state]);
  const total = useMemo(
    () => filterCatalog(state.suppliers, emptyFilters(today)).length,
    [state, today],
  );
  return { categories, ranked, total };
}

function usePick(categories: SuggestionCategory[], go: Go) {
  const navigate = useNavigate();
  return ({ kind, id }: GuidedPick) => {
    if (kind === 'supplier') void navigate(`/supplier/${encodeURIComponent(id)}`);
    else if (kind === 'unit') go({ unit: id });
    else go({ cat: categories.find((c) => c.id === id)?.parentId ?? id });
  };
}

export function GuidedStart({ state, today }: Props) {
  const go = useGo();
  const [showAll, setShowAll] = useState(false);
  const { categories, ranked, total } = useStartData(state, today);
  const rest = ranked.length - TOP_CATEGORIES;
  const pick = usePick(categories, go);
  return (
    <section className={styles.start} aria-labelledby="guided-heading">
      <h2 id="guided-heading" className={styles.heading}>
        מה אתה מחפש?
      </h2>
      <p className={styles.hint}>הקלד שם ספק, תחום, יחידה או ח.פ., או בחר תחום מהרשימה.</p>
      <GuidedBox
        suppliers={state.suppliers}
        categories={categories}
        onPick={pick}
        onSearch={(q) => {
          recordSearch(q);
          go({ q });
        }}
      />
      <PopularSearches
        run={(q) => {
          go({ q });
        }}
      />
      <CategoryButtons entries={showAll ? ranked : ranked.slice(0, TOP_CATEGORIES)} go={go} />
      {!showAll && rest > 0 && (
        <Button
          variant="plain"
          className={styles.more}
          onClick={() => {
            setShowAll(true);
          }}
        >
          עוד {rest} תחומים
        </Button>
      )}
      <Button
        variant="plain"
        className={styles.allLink}
        onClick={() => {
          go({ all: true });
        }}
      >
        לכל <bdi>{total}</bdi> הספקים
      </Button>
    </section>
  );
}
