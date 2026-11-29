import { Button } from '../../../ui/button.tsx';
import styles from './guided.module.css';
import { usePopularSearches } from './use-catalog-hints.ts';

/** "חיפושים נפוצים": up to four terms; each runs that search. Hidden when there are none. */
export function PopularSearches({ run }: { run: (term: string) => void }) {
  const terms = usePopularSearches();
  if (terms.length === 0) return null;
  return (
    <section aria-labelledby="popular-heading" className={styles.popular}>
      <h3 id="popular-heading" className={styles.popularTitle}>
        חיפושים נפוצים
      </h3>
      <ul className={styles.cats}>
        {terms.map((term) => (
          <li key={term}>
            <Button
              variant="plain"
              className={styles.cat}
              onClick={() => {
                run(term);
              }}
            >
              <span dir="auto">{term}</span>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
