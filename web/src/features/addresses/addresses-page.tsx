import { Link, useLoaderData } from 'react-router';
import { DataTable } from '../../ui/data-table.tsx';
import { EmptyState } from '../../ui/empty-state.tsx';
import { ADMIN_BACK, PageHeader } from '../../ui/page-header.tsx';
import { when } from '../../lib/dates.ts';
import { loadAddresses, type AddressesToCheck } from './api/addresses.ts';
import styles from './addresses.module.css';

export const loader = loadAddresses;

const RESULTS: Record<string, string> = {
  not_found: 'לא נמצאה',
  approximate: 'נמצאה רק העיר',
};

const number = new Intl.NumberFormat('he-IL');
const LEAD =
  'כל כתובת של ספק נבדקת מול OpenStreetMap. כתובת שלא נמצאה עדיין מוצגת בעמוד הספק, עם הערה. ' +
  'לתיקון: פותחים את הספק, עורכים את הכתובת ושומרים, והיא נבדקת שוב.';

function Summary({ counts }: Pick<AddressesToCheck, 'counts'>) {
  const stats = [
    { label: 'נמצאו במפה', value: counts.found },
    { label: 'נמצאה רק העיר', value: counts.approximate },
    { label: 'לא נמצאו', value: counts.not_found },
    { label: 'ממתינות לבדיקה', value: counts.waiting },
  ];
  return (
    <ul className={styles.stats} aria-label="סיכום">
      {stats.map((stat) => (
        <li key={stat.label} className={styles.stat}>
          <span className={styles.value}>{number.format(stat.value)}</span>
          <span className={styles.label}>{stat.label}</span>
        </li>
      ))}
    </ul>
  );
}

function AddressTable({ items }: Pick<AddressesToCheck, 'items'>) {
  return (
    <DataTable
      caption="כתובות לבדיקה"
      columns={[
        { id: 'supplier', label: 'ספק' },
        { id: 'value', label: 'הכתובת כפי שנרשמה' },
        { id: 'result', label: 'תוצאה' },
        { id: 'map', label: 'מה המפה מצאה' },
        { id: 'checked', label: 'נבדקה' },
      ]}
      rows={items.map((item) => ({
        id: item.contact_id,
        cells: {
          supplier: <Link to={`/supplier/${item.supplier_id}`}>{item.supplier_name}</Link>,
          value: <bdi>{item.value}</bdi>,
          result: RESULTS[item.result] ?? item.result,
          map: item.map_label ? <bdi>{item.map_label}</bdi> : '—',
          checked: when(item.checked_at),
        },
      }))}
    />
  );
}

/** Spec 4.6: addresses that the map did not find, for an admin to correct. */
export function AddressesPage() {
  const data = useLoaderData<typeof loader>();
  return (
    <div className={styles.page}>
      <PageHeader title="כתובות לבדיקה" lead={LEAD} back={ADMIN_BACK} />
      <Summary counts={data.counts} />
      {data.items.length ? (
        <AddressTable items={data.items} />
      ) : (
        <EmptyState title="אין כתובות לבדיקה">
          <p>כל הכתובות שנבדקו נמצאו במפה.</p>
        </EmptyState>
      )}
    </div>
  );
}
