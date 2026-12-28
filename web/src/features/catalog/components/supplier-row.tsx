import { Link } from 'react-router';
import { supplierPath } from '../../../lib/paths.ts';
import type { Supplier } from '../../../catalog-model.ts';
import { registration } from '../model/registration.ts';
import { parentCategoryNames, registeredAt } from '../model/row-labels.ts';
import { PickButton } from './pick-button.tsx';
import { RegistrationState } from './registration-state.tsx';
import { VenueFacts } from './venue-facts.tsx';
import styles from './supplier-row.module.css';

interface Props {
  supplier: Supplier;
  today: string;
  deferred: boolean;
}

function Categories({ supplier }: Pick<Props, 'supplier'>) {
  return (
    <span className={styles.categories}>
      {parentCategoryNames(supplier.memberships).map((name, i) => (
        <span key={name}>
          {i > 0 && ', '}
          <bdi>{name}</bdi>
        </span>
      ))}
    </span>
  );
}

function Unit({ memberships }: Pick<Supplier, 'memberships'>) {
  const at = registeredAt(memberships);
  if (!at) return null;
  return (
    <span className={styles.unit}>
      {/* The column heading says it on a wide screen; screen readers still get it. */}
      <span className={styles.unitLabel}>רשום אצל </span>
      <bdi>{at.name}</bdi>
      {at.more > 0 && (
        <>
          {' '}
          ועוד <bdi>{String(at.more)}</bdi>
        </>
      )}
    </span>
  );
}

/** One result: name and request toggle, then category, where registered and until when. */
export function SupplierRow({ supplier, today, deferred }: Props) {
  const status = registration(supplier.memberships, today);
  return (
    <li className={deferred ? styles.deferred : styles.row}>
      <div className={styles.nameCell}>
        <Link
          className={styles.name}
          to={supplierPath(supplier.id)}
          state={{ fromCatalog: true }}
          aria-label={`פרטי ספק: ${supplier.name}`}
        >
          <bdi>{supplier.name}</bdi>
        </Link>
        {supplier.inactive && <span className={styles.badge}>לא פעיל</span>}
      </div>
      <PickButton id={supplier.id} name={supplier.name} />
      <Categories supplier={supplier} />
      <Unit memberships={status.memberships} />
      <RegistrationState registration={status} />
      <VenueFacts venue={supplier.venue} />
    </li>
  );
}
