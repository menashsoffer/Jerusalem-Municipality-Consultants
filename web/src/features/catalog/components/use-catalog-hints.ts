import { useEffect, useState } from 'react';
import { identity } from '../../../data/rpc.ts';
import { loadPopularSearches } from '../model/popular-searches.ts';

/** Runs a loader once on mount; a failure leaves the fallback in place. */
function useLoaded<T>(load: () => Promise<T>, fallback: T): T {
  const [value, setValue] = useState(fallback);
  useEffect(() => {
    let live = true;
    load().then(
      (next) => {
        if (live) setValue(next);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per mount
  }, []);
  return value;
}

export function usePopularSearches(): string[] {
  return useLoaded(loadPopularSearches, []);
}

/** The user's unit: the first grant with a unit, or null. */
export function useMyUnitId(): string | null {
  return useLoaded(
    async () => (await identity()).access.grants.find((g) => g.unitId)?.unitId ?? null,
    null,
  );
}
