import type { Location } from 'react-router';

/** Scroll positions are remembered per address, so a changed search is a different position. */
export function getScrollKey(location: Pick<Location, 'pathname' | 'search'>): string {
  return location.pathname + location.search;
}
