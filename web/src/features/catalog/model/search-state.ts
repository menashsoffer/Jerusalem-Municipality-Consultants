export interface SearchState {
  q: string;
  cat: string;
  unit: string;
  all: boolean;
}

export interface KnownIds {
  categoryIds: string[];
  unitIds: string[];
}

export const EMPTY_SEARCH_STATE: SearchState = { q: '', cat: '', unit: '', all: false };

/** Query string (with leading `?`, or empty) holding only the fields that are set. */
export function writeSearchState(state: SearchState): string {
  const params = new URLSearchParams();
  if (state.q !== '') params.set('q', state.q);
  if (state.cat !== '') params.set('cat', state.cat);
  if (state.unit !== '') params.set('unit', state.unit);
  if (state.all) params.set('all', '1');
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
}

/** The id when it is in `known`, otherwise an empty string. */
function knownOrEmpty(value: string, known: string[]): string {
  return known.includes(value) ? value : '';
}

/** Reads a query string; unknown ids are dropped, the first value of a repeat wins. */
export function readSearchState(search: string, known: KnownIds): SearchState {
  const params = new URLSearchParams(search);
  return {
    q: params.get('q') ?? '',
    cat: knownOrEmpty(params.get('cat') ?? '', known.categoryIds),
    unit: knownOrEmpty(params.get('unit') ?? '', known.unitIds),
    all: params.get('all') === '1',
  };
}
