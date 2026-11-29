import { Link } from 'react-router';
import { supplierPath } from '../../../lib/paths.ts';
import type { Supplier } from '../../../catalog-model.ts';
import { parentCategoryNames, registeredAt, validityText } from '../model/row-labels.ts';
import { PickButton } from './pick-button.tsx';
import { VenueFacts } from './venue-facts.tsx';
import styles from './supplier-row.module.css';

interface Props {
  supplier: Supplier;
  today: string;
  deferred: boolean;
}

function Registration({ supplier, today }: Pick<Props, 'supplier' | 'today'>) {
  const at = registeredAt(supplier.memberships);
  if (!at) return null;
  const validity = validityText(at.validUntil, today);
  return (
    <span className={styles.unit}>
      רשום אצל <bdi>{at.name}</bdi>
      {at.more > 0 && (
        <>
          {' '}
          ועוד <bdi>{String(at.more)}</bdi>
        </>
      )}
      {validity && (
        <span className={validity.label === 'פג' ? styles.expired : styles.valid}>
          {' · '}
          {validity.label} <bdi>{validity.date}</bdi>
        </span>
      )}
    </span>
  );
}

/** One compact result: name, a request toggle, categories, where registered, venue facts. */
export function SupplierRow({ supplier, today, deferred }: Props) {
  const parents = parentCategoryNames(supplier.memberships);
  return (
    <li className={deferred ? styles.deferred : styles.row}>
      <div className={styles.line}>
        <Link
          className={styles.name}
          to={supplierPath(supplier.id)}
          state={{ fromCatalog: true }}
          aria-label={`פרטי ספק: ${supplier.name}`}
        >
          <bdi>{supplier.name}</bdi>
        </Link>
        {supplier.inactive && <span className={styles.badge}>לא פעיל</span>}
        <PickButton id={supplier.id} name={supplier.name} />
      </div>
      <div className={styles.line}>
        {parents.length > 0 && (
          <span className={styles.categories}>
            {parents.map((name, i) => (
              <span key={name}>
                {i > 0 && ', '}
                <bdi>{name}</bdi>
              </span>
            ))}
          </span>
        )}
        <Registration supplier={supplier} today={today} />
      </div>
      <VenueFacts venue={supplier.venue} />
    </li>
  );
}
