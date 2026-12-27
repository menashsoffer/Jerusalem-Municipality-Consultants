// The procurement guide's menus (issue #496): the four cards of "מה תרצה לבצע?", the two sub
// menus, and a search over all process names.
import { useState } from 'react';
import { Link, useLoaderData, useParams } from 'react-router';
import { PageHeader } from '../../ui/page-header.tsx';
import { loadGuideIndex, type GuideIndex } from './api/guide.ts';
import { GuideSource } from './guide-source.tsx';
import { processPath, safeUrl } from './model/links.ts';
import styles from './guide.module.css';

export const loader = loadGuideIndex;

const MENUS: Readonly<Record<string, string>> = {
  'other-suppliers': 'התקשרות עם שאר ספקים',
  'expert-consultant': 'העסקת יועץ מומחה',
};

type MenuItem = GuideIndex['menu'][number];

function Card({ item }: { item: MenuItem }) {
  if (item.process_id !== null) {
    return <Link to={processPath(item.process_id)}>{item.label}</Link>;
  }
  if (item.target_menu !== null) {
    return <Link to={`/guide/${item.target_menu}`}>{item.label}</Link>;
  }
  const url = safeUrl(item);
  return url ? (
    <a href={url} target="_blank" rel="noopener noreferrer">
      {item.label} (מסמך חיצוני)
    </a>
  ) : (
    <span>{item.label}</span>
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
  return (
    <div className={styles.page}>
      <PageHeader
        title={MENUS[key] ?? 'מה תרצה לבצע?'}
        lead="תהליכי התקשרות ותשלום בעירייה: השלבים, מי אחראי על כל שלב, הטפסים והקישורים."
        {...(key === 'home' ? {} : { back: { to: '/guide', label: 'כל התהליכים' } })}
      />
      <GuideSource />
      <ul className={styles.cards} aria-label="אפשרויות">
        {[...cards, ...tabs].map((item) => (
          <li key={item.id}>
            <Card item={item} />
          </li>
        ))}
      </ul>
      {key === 'home' && <Search processes={index.processes} />}
    </div>
  );
}
