// The top of every screen (ui-building-blocks-spec-he.md 3 and 7): back row, title, one line
// on what the screen is for, and the screen's own action.
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Button } from './button.tsx';
import { Icon } from './icon.tsx';
import styles from './page-header.module.css';

/** The id of the admin menu's panel, which the "ניהול" tab in the site header opens. */
export const ADMIN_MENU_ID = 'admin-menu';

interface Back {
  to: string;
  label: string;
  /** A menu panel (popover id) that the back row opens in place of going back. */
  menu?: string;
}

/**
 * The back row of every admin screen (navigation-spec-he.md 3.4): "ניהול › שם המסך", where
 * "ניהול" opens the same menu as the tab, so the next admin screen is one click away.
 */
export const ADMIN_BACK: Back = { to: '/admin', label: 'ניהול', menu: ADMIN_MENU_ID };

interface Props {
  title: string;
  lead?: string;
  /** Left out on the home screens of the three areas. */
  back?: Back;
  action?: ReactNode;
}

function BackRow({ back, title }: { back: Back; title: string }) {
  if (!back.menu) {
    return (
      <Link to={back.to} className={styles.back} aria-label={back.label}>
        <Icon name="back" />
        <span className={styles.backLabel}>{back.label}</span>
      </Link>
    );
  }
  return (
    <nav aria-label="מיקום במערכת" className={styles.trail}>
      <Button
        variant="plain"
        className={styles.menuButton}
        popoverTarget={back.menu}
        aria-haspopup="true"
        aria-label={`${back.label}, פתיחת תפריט הניהול`}
      >
        {back.label}
      </Button>
      <span aria-hidden="true">›</span>
      <span aria-current="page" className={styles.here}>
        {title}
      </span>
    </nav>
  );
}

export function PageHeader({ title, lead, back, action }: Props) {
  return (
    <header className={styles.header}>
      {back && <BackRow back={back} title={title} />}
      <div className={styles.titleRow}>
        <div>
          <h1 tabIndex={-1}>{title}</h1>
          {lead && <p className={styles.lead}>{lead}</p>}
        </div>
        {action && <div className={styles.action}>{action}</div>}
      </div>
    </header>
  );
}
