import type { Supplier } from '../../../catalog-model.ts';
import { StatusMessage } from '../../../ui/status-message.tsx';
import { countByCategory } from '../model/counts.ts';
import styles from './catalog.module.css';

interface Props {
  shown: number;
  total: number;
  /** The chosen category and every catalog supplier, for "מתוך M בתחום". */
  category?: { id: string; all: Supplier[] } | undefined;
}

function categoryTotal(category: NonNullable<Props['category']>): number {
  return countByCategory(category.all).find((e) => e.key === category.id)?.count ?? 0;
}

export function ResultsHead({ shown, total, category }: Props) {
  return (
    <>
      <div className={styles.resultsHead}>
        <h2>
          <bdi>{total.toLocaleString('he-IL')}</bdi> ספקים מתאימים
          {category && (
            <>
              {' '}
              מתוך <bdi>{categoryTotal(category).toLocaleString('he-IL')}</bdi> בתחום
            </>
          )}
        </h2>
        <StatusMessage>
          {shown < total
            ? `מציג ${String(shown)} מתוך ${String(total)} תוצאות…`
            : 'כל התוצאות מוצגות.'}
        </StatusMessage>
      </div>
      <p className={styles.dataNote}>
        הנתונים מפרסומי העירייה וטרם אומתו במלואם. חיפושים ופעולות של משתמשים מחוברים עשויים להירשם
        לצורכי בקרה.
      </p>
    </>
  );
}
