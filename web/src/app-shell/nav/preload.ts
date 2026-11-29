import type { FocusEvent, PointerEvent } from 'react';

import { rowFor } from '../route-match.ts';
import { SCREEN_ROUTES, type ScreenRoute } from '../route-table.ts';

/** Ids of screens whose code was already requested (router spec 4.6). Code only, never data. */
const requested = new Set<string>();

/** Forgets what was preloaded. For tests. */
export function resetPreloaded(): void {
  requested.clear();
}

function preload(to: string, rows: readonly ScreenRoute[]): void {
  const row = rowFor(to, rows);
  if (!row || requested.has(row.id)) return;
  requested.add(row.id);
  // A failed download is swallowed; the next hover may retry.
  row.load().catch(() => requested.delete(row.id));
}

/** Handlers for a tab link that start downloading its screen's code on hover or focus. */
export function preloadHandlers(to: string, rows: readonly ScreenRoute[] = SCREEN_ROUTES) {
  return {
    onPointerEnter: (event: PointerEvent) => {
      if (event.pointerType !== 'touch') preload(to, rows);
    },
    onFocus: (_event: FocusEvent) => {
      preload(to, rows);
    },
  };
}
