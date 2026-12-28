import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { Access } from '../../../data/access.ts';
import { permitted } from '../../../data/rpc.ts';
import type { HomeOverview } from '../model/overview.ts';
import styles from '../home.module.css';

function number(value: number): string {
  return value.toLocaleString('he-IL');
}

interface StatProps {
  label: string;
  /** The screen where the number can be changed; left out for someone who may not open it. */
  to?: string | undefined;
  children: ReactNode;
}

function Stat({ label, to, children }: StatProps) {
  return (
    <li className={styles.stat}>
      {to ? <Link to={to}>{label}</Link> : <span className={styles.muted}>{label}</span>}
      {children}
    </li>
  );
}

/** Four numbers on the state of the registries; each leads to the screen that changes it. */
export function RegistryState({ overview, access }: { overview: HomeOverview; access: Access }) {
  const verified = overview.memberships
    ? Math.round((overview.memberships_verified / overview.memberships) * 100)
    : 0;
  const missing = overview.active_suppliers - overview.suppliers_identified;
  return (
    <section aria-labelledby="home-state" className={styles.state}>
      <h2 id="home-state">מצב המאגרים</h2>
      <ul className={styles.stats}>
        <Stat label="ספקים פעילים" to="/catalog">
          <strong className={styles.number}>{number(overview.active_suppliers)}</strong>
          <span className={styles.muted}>ב-{number(overview.registries)} מאגרים</span>
        </Stat>
        <Stat
          label="שיוכים שנבדקו"
          to={permitted(access, ['unit_manager']) ? '/registries' : undefined}
        >
          <strong className={styles.number}>
            {number(overview.memberships_verified)}{' '}
            <span className={styles.of}>מתוך {number(overview.memberships)}</span>
          </strong>
          <meter
            className={styles.meter}
            min={0}
            max={100}
            value={verified}
            aria-label={`${String(verified)}% מהשיוכים נבדקו`}
          />
        </Stat>
        <Stat label="ספקים עם מזהה מאושר" to={permitted(access, []) ? '/identifiers' : undefined}>
          <strong className={styles.number}>{number(overview.suppliers_identified)}</strong>
          <span className={styles.muted}>חסר ל-{number(Math.max(missing, 0))}</span>
        </Stat>
        <Stat label="בקשות התקשרות פתוחות" to="/engagement">
          <strong className={styles.number}>{number(overview.my_open_requests)}</strong>
          <span className={styles.muted}>ביחידות שלך</span>
        </Stat>
      </ul>
    </section>
  );
}
