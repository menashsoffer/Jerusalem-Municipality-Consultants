import { Link, useLoaderData } from 'react-router';

import { useCatalogSnapshot } from '../data/react-catalog.ts';
import { api } from '../data/api.ts';
import { identity } from '../data/rpc.ts';
import { z } from '../data/zod.ts';
import { loadInbox, type Inbox as InboxData } from '../features/inbox/api/inbox.ts';
import { Inbox } from '../features/inbox/components/inbox.tsx';
import { Icon } from '../ui/icon.tsx';
import { Notice } from '../ui/notice.tsx';
import { PageHeader } from '../ui/page-header.tsx';
import {
  allowedScreens,
  badgeText,
  busy,
  busyFirst,
  waitingText,
  type AdminScreen,
  type OverviewKey,
} from './screens.ts';
import styles from './home-page.module.css';

type Counts = Partial<Record<OverviewKey, number | undefined>>;
const count = z.number().int().nonnegative().optional();
const overviewSchema = z.object({
  users_pending: count,
  identifiers_pending: count,
  categories_pending: count,
  thresholds_pending: count,
  addresses_not_found: count,
  supplier_links_pending: count,
});

interface CardsProps {
  title: string;
  screens: AdminScreen[];
  counts: Counts;
}

/** One small tile per screen: its icon and name, and a number when work waits there. */
function Cards({ title, screens, counts }: CardsProps) {
  if (!screens.length) return null;
  return (
    <section aria-label={title}>
      <h2>{title}</h2>
      <ul className={styles.grid}>
        {busyFirst(screens, counts).map((screen) => (
          <li key={screen.to} className={styles.card} data-busy={busy(screen, counts) || undefined}>
            <Icon name={screen.icon} />
            <Link to={screen.to} className={styles.link}>
              {screen.title}
            </Link>
            <Waiting screen={screen} counts={counts} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Waiting({ screen, counts }: { screen: AdminScreen; counts: Counts }) {
  const text = waitingText(screen, counts);
  if (!text) return null;
  const count = screen.waiting ? counts[screen.waiting.key] : undefined;
  return (
    <>
      {busy(screen, counts) && (
        <span aria-hidden="true" className={styles.badge}>
          {badgeText(count ?? 0)}
        </span>
      )}
      <span className={styles.srOnly}>{text}</span>
    </>
  );
}

/** Counters are a convenience: if they cannot be read, the cards show without them. */
export async function overview(): Promise<Counts> {
  try {
    return await api({ path: 'overview/admin', body: null }, overviewSchema);
  } catch {
    return {};
  }
}

/** Null when the list cannot be read; the screen says so and the cards still lead to the work. */
async function inboxOrNull(): Promise<InboxData | null> {
  try {
    return await loadInbox();
  } catch {
    return null;
  }
}

interface HomeData {
  counts: Counts;
  inbox?: InboxData | null;
}

/** The cards depend on the user's roles, so they wait for server access and the counters. */
export async function loader(): Promise<HomeData> {
  const [, counts, inbox] = await Promise.all([identity(), overview(), inboxOrNull()]);
  return { counts, inbox };
}

/**
 * Landing screen of the admin section: only the screens this user may open (spec 8.1).
 * The inbox counts its own types, so beside it the cards count only what it leaves out.
 */
export function HomePage() {
  const access = useCatalogSnapshot()?.access;
  const screens = allowedScreens(access);
  const { counts = {}, inbox } = useLoaderData<HomeData | null>() ?? {};
  return (
    <>
      <PageHeader title="ניהול" />
      {access && !screens.length && (
        <Notice tone="info" title="אין לך מסכי ניהול.">
          המסכים כאן מיועדים לעורכים, למנהלי יחידות, למבקרים ולמנהל המערכת.
        </Notice>
      )}
      {screens.length > 0 && inbox !== undefined && <Inbox inbox={inbox} />}
      <Cards
        title="מסכים"
        screens={screens}
        counts={inbox ? { addresses_not_found: counts.addresses_not_found } : counts}
      />
    </>
  );
}
