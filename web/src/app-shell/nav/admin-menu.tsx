// The "ניהול" tab and its menu (navigation-spec-he.md 3.2 and 4): a panel under the tab on a
// computer and a sheet from the bottom on a phone, with the admin screens this user may open,
// grouped as on /admin, and how much waits on each. The tab carries the total.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import type { Access } from '../../data/access.ts';
import { Button } from '../../ui/button.tsx';
import { Icon } from '../../ui/icon.tsx';
import { ADMIN_MENU_ID } from '../../ui/page-header.tsx';
import {
  allowedScreens,
  badgeText,
  waitingTotal,
  type AdminScreen,
  type OverviewKey,
} from '../screens.ts';
import nav from './nav.module.css';
import styles from './admin-menu.module.css';

const MENU_ID = ADMIN_MENU_ID;
type Counts = Partial<Record<OverviewKey, number | undefined>>;

/**
 * The counters from admin_overview, read once and again after each move between screens, since
 * the work done on a screen changes them. The reader loads on use, so it stays out of the
 * first bundle; without counters the menu simply shows no badges.
 */
function useCounts(screens: readonly AdminScreen[]): Counts {
  const { pathname } = useLocation();
  const [counts, setCounts] = useState<Counts>({});
  const wanted = screens.some((s) => s.waiting);
  useEffect(() => {
    if (!wanted) return;
    let current = true;
    void import('../home-page.tsx')
      .then((page) => page.overview())
      .then((next) => {
        if (current) setCounts(next);
      });
    return () => {
      current = false;
    };
  }, [wanted, pathname]);
  return counts;
}

function Badge({ count }: { count: number }) {
  if (count <= 0) return null;
  return <span className={styles.badge}>{badgeText(count)}</span>;
}

/** Arrow keys move between the rows; Home and End jump to the ends. */
function moveFocus(panel: HTMLElement, event: KeyboardEvent) {
  const rows = [...panel.querySelectorAll<HTMLElement>('a')];
  const at = rows.findIndex((row) => row === document.activeElement);
  const next: Record<string, number> = {
    ArrowDown: at + 1,
    ArrowUp: at - 1,
    Home: 0,
    End: rows.length - 1,
  };
  const to = next[event.key];
  if (to === undefined || !rows.length) return;
  event.preventDefault();
  rows[(to + rows.length) % rows.length]?.focus();
}

function useArrowKeys() {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = panel.current;
    if (!element) return;
    const onKey = (event: KeyboardEvent) => {
      moveFocus(element, event);
    };
    element.addEventListener('keydown', onKey);
    return () => {
      element.removeEventListener('keydown', onKey);
    };
  }, []);
  return panel;
}

interface GroupProps {
  title: string;
  screens: AdminScreen[];
  counts: Counts;
  close: () => void;
}

function Group({ title, screens, counts, close }: GroupProps) {
  if (!screens.length) return null;
  return (
    <section className={styles.group} aria-label={title}>
      <h2>{title}</h2>
      {screens.map((screen) => (
        <Link key={screen.to} to={screen.to} className={styles.row} onClick={close}>
          <Icon name={screen.icon} className={nav.icon} />
          <span>{screen.title}</span>
          <Badge count={waitingTotal([screen], counts)} />
        </Link>
      ))}
    </section>
  );
}

interface Props {
  access: Access | null | undefined;
  current: boolean;
  /** The tab's own icon, drawn like the other tabs. */
  icon: ReactNode;
}

export function AdminMenu({ access, current, icon }: Props) {
  const screens = allowedScreens(access);
  const counts = useCounts(screens);
  const total = waitingTotal(screens, counts);
  const close = () => document.getElementById(MENU_ID)?.hidePopover();
  const panel = useArrowKeys();
  return (
    <>
      <Button
        variant="plain"
        className={`${nav.tab ?? ''} ${styles.tabButton ?? ''}`}
        popoverTarget={MENU_ID}
        aria-haspopup="true"
        aria-label={total > 0 ? `ניהול, ${total.toLocaleString('he-IL')} ממתינים` : 'ניהול'}
        aria-current={current ? 'page' : undefined}
      >
        {icon}
        ניהול
        <Badge count={total} />
      </Button>
      <div ref={panel} id={MENU_ID} popover="auto" className={styles.panel}>
        <nav aria-label="מסכי ניהול" className={styles.groups}>
          <Group
            title="מחכה לך"
            screens={screens.filter((s) => s.group === 'work')}
            counts={counts}
            close={close}
          />
          <Group
            title="כלים"
            screens={screens.filter((s) => s.group === 'tools')}
            counts={counts}
            close={close}
          />
        </nav>
        <Link to="/admin" className={styles.all} onClick={close}>
          כל מסכי הניהול
        </Link>
      </div>
    </>
  );
}
