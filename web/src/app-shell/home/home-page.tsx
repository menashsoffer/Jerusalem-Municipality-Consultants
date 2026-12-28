import { useState, type SyntheticEvent } from 'react';
import { Link, redirect, useLoaderData, useNavigate } from 'react-router';
import { overview as adminOverview } from '../home-page.tsx';
import { allowedScreens } from '../screens.ts';
import { api } from '../../data/api.ts';
import { getAdminSession, identity, type Identity } from '../../data/rpc.ts';
import { z } from '../../data/zod.ts';
import { useCatalogSnapshot } from '../../data/react-catalog.ts';
import { IconButton } from '../../ui/icon-button.tsx';
import { Notice } from '../../ui/notice.tsx';
import { QuickActions } from './components/quick-actions.tsx';
import { RegistryState } from './components/registry-state.tsx';
import { WaitingList } from './components/waiting-list.tsx';
import {
  homeSchema,
  waitingItems,
  waitingLead,
  type AdminCounts,
  type HomeOverview,
  type PopularSearch,
} from './model/overview.ts';
import { busiestRegistries, greeting } from './model/popular.ts';
import { useMyName } from '../account-name.ts';
import { Button } from '../../ui/button.tsx';
import { ChatHome } from './chat-home.tsx';
import { setHomeView, useHomeView } from './model/home-view.ts';
import styles from './home.module.css';

interface HomeData {
  who: Identity;
  home: HomeOverview | null;
  counts: AdminCounts;
}

/** The overview is a convenience: if it cannot be read, the screen shows without it. */
async function homeOverview(): Promise<HomeOverview | null> {
  try {
    return await api({ path: 'overview/home', body: null }, homeSchema);
  } catch {
    return null;
  }
}

/** Only active staff have a home screen; everyone else goes to the catalog's own explanation. */
export async function loader(): Promise<HomeData | Response> {
  if (!getAdminSession()) return redirect('/catalog');
  const who = await identity();
  if (who.access.state !== 'active' || !(who.access.member || who.access.admin))
    return redirect('/catalog');
  const [home, counts] = await Promise.all([homeOverview(), adminOverview()]);
  return { who, home, counts };
}

function SupplierSearch() {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Counted anonymously for the popular searches; a failure must never stop the search.
    if (query.trim()) {
      api({ path: 'overview/search', body: { query } }, z.null()).catch(() => undefined);
    }
    void navigate('/catalog', { state: { query } });
  };
  return (
    <search>
      {/* The magnifier inside the box, not a text button (Menash, 26.11.2026). */}
      <form className={styles.search} onSubmit={submit}>
        <input
          type="search"
          dir="auto"
          aria-label="חיפוש ספק"
          placeholder="שם ספק, תחום או ח.פ., למשל: הדרכה"
          value={query}
          onChange={(e) => {
            setQuery(e.currentTarget.value);
          }}
        />
        <IconButton type="submit" icon="search" label="חיפוש" />
      </form>
    </search>
  );
}

/** The registries with the most suppliers, once the catalog has loaded; nothing before. */
function BusiestChips() {
  const suppliers = useCatalogSnapshot()?.suppliers ?? [];
  const busiest = busiestRegistries(suppliers);
  if (busiest.length === 0) return null;
  return (
    <div className={styles.chips}>
      <span className={styles.muted}>הכי הרבה ספקים:</span>
      {busiest.map((registry) => (
        <Link
          key={registry.id}
          to="/catalog"
          state={{ registry: registry.id }}
          className={styles.chip}
          aria-label={`${registry.name}, ${registry.count.toLocaleString('he-IL')} ספקים`}
        >
          {registry.name}
        </Link>
      ))}
    </div>
  );
}

/** What staff searched most in 30 days; until there is enough, the busiest registries. */
function PopularChips({ popular }: { popular: readonly PopularSearch[] }) {
  if (popular.length === 0) return <BusiestChips />;
  return (
    <div className={styles.chips}>
      <span className={styles.muted}>חיפושים נפוצים:</span>
      {popular.map(({ term }) => (
        <Link key={term} to="/catalog" state={{ query: term }} className={styles.chip}>
          <bdi>{term}</bdi>
        </Link>
      ))}
    </div>
  );
}

/** Administrators, who have מנש, can go back to the chat home. */
function ChatSwitch() {
  return (
    <Button
      variant="quiet"
      onClick={() => {
        setHomeView('chat');
      }}
    >
      תצוגת צ'אט
    </Button>
  );
}

interface HeroProps {
  lead: string;
  popular: readonly PopularSearch[];
  admin: boolean;
}

function Hero({ lead, popular, admin }: HeroProps) {
  const firstName = useMyName()?.first;
  return (
    <section className={[styles.panel, styles.hero].join(' ')} aria-labelledby="home-title">
      <div className={styles.heroTop}>
        <h1 id="home-title" tabIndex={-1} data-volatile>
          {greeting(new Date(), firstName)}
        </h1>
        {admin ? <ChatSwitch /> : null}
      </div>
      <p className={styles.lead}>{lead}</p>
      <SupplierSearch />
      <PopularChips popular={popular} />
    </section>
  );
}

/**
 * The home screen. Administrators start at the chat with מנש (Menash, 27.12.2026) and can switch
 * to the pages home (option B, 26.11.2026): search, the lanes of what waits, the state.
 */
export function HomePage() {
  const { who, home, counts } = useLoaderData<HomeData>();
  const view = useHomeView();
  const items = waitingItems(home, allowedScreens(who.access), counts);
  const admin = who.access.state === 'active' && who.access.admin;
  if (admin && view === 'chat') return <ChatHome items={items} />;
  return (
    <div className={styles.home}>
      <div className={styles.layout}>
        <Hero lead={waitingLead(items)} popular={home?.popular_searches ?? []} admin={admin} />
        <QuickActions access={who.access} />
        <WaitingList items={items} />
        {home ? (
          <RegistryState overview={home} access={who.access} />
        ) : (
          <div className={styles.state}>
            <Notice tone="info" title="מצב המאגרים לא נטען.">
              אפשר להמשיך לעבוד. המספרים יופיעו בכניסה הבאה.
            </Notice>
          </div>
        )}
      </div>
    </div>
  );
}
