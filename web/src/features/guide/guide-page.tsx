// The procurement guide's menus (issue #496): the four cards of "מה תרצה לבצע?", the two sub
// menus, and a search over all process names.
import { useState } from 'react';
import { Link, useLoaderData, useParams } from 'react-router';
import { PageHeader } from '../../ui/page-header.tsx';
import { loadGuideIndex, type GuideIndex } from './api/guide.ts';
import { Scene } from './art/scene.tsx';
import { GuideFrame } from './guide-frame.tsx';
import { processPath, safeUrl } from './model/links.ts';
import { coverOf } from './model/scenes.ts';
import { useWalkMotion } from './use-walk-motion.ts';
import { cardDelay } from './walk-parts.tsx';
import styles from './guide.module.css';

export const loader = loadGuideIndex;

const MENUS: Readonly<Record<string, string>> = {
  'other-suppliers': 'התקשרות עם שאר ספקים',
  'expert-consultant': 'העסקת יועץ מומחה',
};

type MenuItem = GuideIndex['menu'][number];

const MENU_COVERS: Readonly<Record<string, string>> = { 'expert-consultant': 'expert' };

function coverOfItem(item: MenuItem, processes: GuideIndex['processes']): string {
  if (item.target_menu !== null) return MENU_COVERS[item.target_menu] ?? 'contract';
  const process = processes.find((p) => p.id === item.process_id);
  return process ? coverOf(process.title) : 'book';
}

const menuPath = (item: MenuItem) => item.target_menu && `/guide/${item.target_menu}`;

function Card({ item, cover }: { item: MenuItem; cover: string }) {
  const picture = <Scene name={cover} className={styles.cover} />;
  const path = item.process_id === null ? menuPath(item) : processPath(item.process_id);
  if (path) {
    return (
      <Link to={path} className={styles.card}>
        {picture}
        <span>{item.label}</span>
      </Link>
    );
  }
  const url = safeUrl(item);
  return url ? (
    <a href={url} target="_blank" rel="noopener noreferrer" className={styles.card}>
      {picture}
      <span>{item.label} (מסמך חיצוני)</span>
    </a>
  ) : (
    <span className={styles.card}>
      {picture}
      <span>{item.label}</span>
    </span>
  );
}

function Search({ processes }: Pick<GuideIndex, 'processes'>) {
  const [query, setQuery] = useState('');
  const words = query.trim();
  const found = words ? processes.filter((p) => p.title.includes(words)) : [];
  return (
    <section className={styles.search}>
      <label htmlFor="guide-search-input">חיפוש תהליך לפי שם</label>
      <input
        id="guide-search-input"
        type="search"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
        }}
        placeholder="למשל: תשלום"
      />
      {words && (
        <ul aria-label="תהליכים שנמצאו">
          {found.map((p) => (
            <li key={p.id}>
              <Link to={processPath(p.id)}>{p.title}</Link>
            </li>
          ))}
          {found.length === 0 && <li>לא נמצא תהליך בשם הזה.</li>}
        </ul>
      )}
    </section>
  );
}

export function GuidePage() {
  const index = useLoaderData<typeof loader>();
  const { menu } = useParams();
  const key = menu && MENUS[menu] ? menu : 'home';
  const cards = index.menu.filter((item) => item.menu === key);
  const tabs = key === 'home' ? index.menu.filter((item) => item.menu === 'tab') : [];
  useWalkMotion(key);
  return (
    <GuideFrame>
      <PageHeader
        title={MENUS[key] ?? 'מה תרצה לבצע?'}
        lead="בוחרים תהליך התקשרות או תשלום, ואנחנו מלווים אותך שלב אחר שלב עד הסוף."
        {...(key === 'home' ? {} : { back: { to: '/guide', label: 'כל התהליכים' } })}
      />
      {/* Above the cards: whoever knows the process's name finds it first (UX review #513). */}
      {key === 'home' && <Search processes={index.processes} />}
      <ul className={styles.cards} aria-label="אפשרויות">
        {[...cards, ...tabs].map((item, at) => (
          <li key={item.id} style={cardDelay(at)}>
            <Card item={item} cover={coverOfItem(item, index.processes)} />
          </li>
        ))}
      </ul>
    </GuideFrame>
  );
}
