import { useState, useSyncExternalStore } from 'react';
import type { Supplier } from '../../../catalog-model.ts';
import { createBatches, BATCH_SIZE } from '../model/batches.ts';
import { SupplierRow } from './supplier-row.tsx';
import { ResultsHead } from './results-head.tsx';
import { NoResults, type FallbackContext } from './no-results.tsx';
import styles from './catalog.module.css';

interface Props {
  suppliers: Supplier[];
  today: string;
  /** Clears the search and every filter, offered when nothing matches. */
  reset?: (() => void) | undefined;
  /** The search, the whole catalog and the categories, for the heading and the no-result block. */
  fallback?: FallbackContext | undefined;
}

export function Results({ suppliers, today, reset, fallback }: Props) {
  const [batches] = useState(() => createBatches(suppliers.length));
  const count = useSyncExternalStore(batches.subscribe, batches.getSnapshot, batches.getSnapshot);
  if (!suppliers.length) return <NoResults reset={reset} fallback={fallback} />;
  const cat = fallback?.search.cat;
  return (
    <section aria-label="תוצאות החיפוש">
      <ResultsHead
        shown={count}
        total={suppliers.length}
        category={fallback && cat ? { id: cat, all: fallback.all } : undefined}
      />
      <ul
        ref={(node) => {
          if (node) return batches.mount();
          return undefined;
        }}
        className={styles.results}
        aria-label="ספקים"
        aria-busy={count < suppliers.length}
      >
        {suppliers.slice(0, count).map((supplier, index) => (
          <SupplierRow
            key={supplier.id}
            supplier={supplier}
            today={today}
            deferred={index >= BATCH_SIZE}
          />
        ))}
      </ul>
    </section>
  );
}
