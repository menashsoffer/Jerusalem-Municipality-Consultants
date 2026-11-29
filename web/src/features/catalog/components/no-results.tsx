import type { Supplier } from '../../../catalog-model.ts';
import { EmptyState } from '../../../ui/empty-state.tsx';
import { Button } from '../../../ui/button.tsx';
import { buildFallback, type Fallback, type FallbackCategory } from '../model/fallback.ts';
import type { SearchState } from '../model/search-state.ts';

export interface FallbackContext {
  search: SearchState;
  all: Supplier[];
  categories: FallbackCategory[];
  /** Applies a new search state to the catalog filters. */
  apply: (next: SearchState) => void;
}

interface Props {
  reset?: (() => void) | undefined;
  fallback?: FallbackContext | undefined;
}

interface SuggestionProps {
  result: Fallback;
  apply: FallbackContext['apply'];
  reset: (() => void) | undefined;
}

function Suggestions({ result, apply, reset }: SuggestionProps) {
  if (result.kind === 'unit-dropped') {
    const { categoryName, unitName, categorySupplierCount } = result.message;
    return (
      <>
        <p>
          אין ספקים ביחידה <bdi>{unitName}</bdi> בתחום <bdi>{categoryName}</bdi>. הורדנו את היחידה:
          בתחום יש <bdi>{categorySupplierCount.toLocaleString('he-IL')}</bdi> ספקים.
        </p>
        <Button
          variant="secondary"
          onClick={() => {
            apply(result.state);
          }}
        >
          הצגת ספקי התחום
        </Button>
      </>
    );
  }
  if (result.kind === 'nearest-categories') {
    return (
      <ul aria-label="תחומים קרובים">
        {result.categories.map((c) => (
          <li key={c.id}>
            <Button
              variant="quiet"
              onClick={() => {
                apply({ q: '', cat: c.id, unit: '', all: false });
              }}
            >
              {c.name}
            </Button>
          </li>
        ))}
      </ul>
    );
  }
  return reset ? (
    <Button variant="quiet" onClick={reset}>
      לכל הספקים
    </Button>
  ) : null;
}

export function NoResults({ reset, fallback }: Props) {
  const result = fallback && buildFallback(fallback.search, fallback.all, fallback.categories);
  return (
    <EmptyState title="לא נמצאו ספקים">
      <p>אפשר לשנות את החיפוש או את המסננים.</p>
      {fallback && result && <Suggestions result={result} apply={fallback.apply} reset={reset} />}
      {reset && (
        <Button variant="secondary" onClick={reset} data-usage="catalog.reset">
          ניקוי החיפוש והמסננים
        </Button>
      )}
    </EmptyState>
  );
}
