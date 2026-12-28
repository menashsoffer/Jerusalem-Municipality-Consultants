import type { Supplier } from '../../catalog-model.ts';
import { identifierDigits, identifierMatches, normalize } from '../../catalog-search.ts';
import type { Access, Role } from '../../data/access.ts';
import { permitted } from '../../data/rpc.ts';
import { supplierPath } from '../../lib/paths.ts';
import type { IconName } from '../../ui/icon.tsx';

export interface Result {
  to: string;
  title: string;
  /** A word beside the title; empty for a screen, whose icon says enough. */
  note: string;
  icon: IconName;
}

const SUPPLIERS_SHOWN = 7;

/** What the search needs of a router route. The table itself is not imported: a second user of
 *  it would split the first-load bundle and push it over its budget. */
export interface Screen {
  path?: string | undefined;
  handle?: unknown;
  children?: readonly Screen[] | undefined;
}

interface Site {
  access: Access | null;
  suppliers: readonly Supplier[];
  /** The staff screens, nested as in the router. */
  screens: readonly Screen[];
}

interface Handle {
  title: string;
  roles?: readonly Role[];
}

/** "registries/:version?" opens without its parameter; "supplier/:id" does not open at all. */
function pathOf(path = ''): string | null {
  if (path === '*' || path === 'auth' || /:\w+(\/|$)/.test(path)) return null;
  return `/${path.replace(/\/:.*/, '')}`;
}

const mayOpen = (access: Access | null, roles?: readonly Role[]) =>
  !roles || (access !== null && permitted(access, roles));

/** Every screen that opens without an id and that this person may open. */
function places({ access, screens }: Site): Result[] {
  const found = new Map<string, Result>();
  for (const { path, handle } of screens.flatMap((s) => s.children ?? [s])) {
    const { title, roles } = (handle ?? {}) as Partial<Handle>;
    const to = pathOf(path);
    // An old address keeps its screen's title and comes after it, so the first one stays.
    if (!title || !to || found.has(title) || !mayOpen(access, roles)) continue;
    found.set(title, { to, title, note: '', icon: 'open' });
  }
  return [...found.values()];
}

/** Names that start with the query first, then names that only contain it. */
function suppliersFor(typed: string, suppliers: readonly Supplier[]): Result[] {
  const query = normalize(typed);
  const digits = identifierDigits(typed);
  const rank = (s: Supplier) => (s.searchNames.some((name) => name.startsWith(query)) ? 0 : 1);
  return suppliers
    .filter(
      (s) =>
        s.searchNames.some((name) => name.includes(query)) ||
        identifierMatches(s.identifiers, digits),
    )
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, SUPPLIERS_SHOWN)
    .map((s) => ({
      to: supplierPath(s.id),
      title: s.name,
      note: s.inactive ? 'ספק לא פעיל' : 'ספק',
      icon: 'building' as const,
    }));
}

/** With nothing typed: the screens. Otherwise screens and suppliers, then the full search. */
export function quickResults(typed: string, site: Site): Result[] {
  const query = normalize(typed);
  if (!query) return places(site);
  return [
    ...places(site).filter((place) => normalize(place.title).includes(query)),
    ...suppliersFor(typed, site.suppliers),
    {
      to: `/catalog?q=${encodeURIComponent(typed.trim())}`,
      title: `חיפוש "${typed.trim()}" בכל הספקים`,
      note: 'גם לפי תחום',
      icon: 'search',
    },
  ];
}
