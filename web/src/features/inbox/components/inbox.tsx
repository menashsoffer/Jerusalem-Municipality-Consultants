import { useState } from 'react';
import { Link } from 'react-router';

import { dayOf } from '../../../lib/dates.ts';
import { Button } from '../../../ui/button.tsx';
import { Notice } from '../../../ui/notice.tsx';
import type { Inbox as InboxData, InboxItem, InboxType } from '../api/inbox.ts';
import { nameText, proposalText, sourceText, TYPES } from '../model/wording.ts';
import styles from './inbox.module.css';

/** Rows shown at first, and added by each "הצגת עוד". */
const PAGE = 25;

function Row({ item }: { item: InboxItem }) {
  const source = sourceText(item);
  return (
    <li className={styles.row}>
      <Link to={TYPES[item.type].to} className={styles.name}>
        <bdi>{nameText(item)}</bdi>
      </Link>
      <span className={styles.type}>{TYPES[item.type].one}</span>
      <span className={styles.proposal}>
        <bdi>{proposalText(item)}</bdi>
      </span>
      <span className={styles.meta}>
        {source && (
          <>
            <bdi>{source}</bdi>
            {' · '}
          </>
        )}
        ממתין מ-{dayOf(item.since)}
      </span>
    </li>
  );
}

interface FilterProps {
  label: string;
  count: number;
  pressed: boolean;
  onPress: () => void;
}

function Filter({ label, count, pressed, onPress }: FilterProps) {
  return (
    <li>
      <Button variant="plain" className={styles.filter} aria-pressed={pressed} onClick={onPress}>
        {label} <bdi className={styles.count}>{count.toLocaleString('he-IL')}</bdi>
      </Button>
    </li>
  );
}

interface FiltersProps extends InboxData {
  chosen: InboxType | null;
  onChoose: (type: InboxType | null) => void;
}

/** One filter per type that has something waiting; with a single type there is no choice. */
function Filters({ types, items, chosen, onChoose }: FiltersProps) {
  const counts = types
    .map((type) => ({ type, count: items.filter((item) => item.type === type).length }))
    .filter(({ count }) => count > 0);
  if (counts.length < 2) return null;
  return (
    <ul className={styles.filters} aria-label="סינון לפי סוג">
      <Filter
        label="הכל"
        count={items.length}
        pressed={chosen === null}
        onPress={() => {
          onChoose(null);
        }}
      />
      {counts.map(({ type, count }) => (
        <Filter
          key={type}
          label={TYPES[type].many}
          count={count}
          pressed={chosen === type}
          onPress={() => {
            onChoose(type);
          }}
        />
      ))}
    </ul>
  );
}

function List({ types, items }: InboxData) {
  const [chosen, setChosen] = useState<InboxType | null>(null);
  const [limit, setLimit] = useState(PAGE);
  if (!items.length) return <p className={styles.none}>אין פריטים שממתינים לטיפול שלך.</p>;
  const matching = chosen ? items.filter((item) => item.type === chosen) : items;
  const choose = (type: InboxType | null) => {
    setChosen(type);
    setLimit(PAGE);
  };
  const left = matching.length - limit;
  return (
    <>
      <Filters types={types} items={items} chosen={chosen} onChoose={choose} />
      <ul className={styles.rows} aria-label="פריטים שממתינים">
        {matching.slice(0, limit).map((item) => (
          <Row key={`${item.type}-${item.id}`} item={item} />
        ))}
      </ul>
      {left > 0 && (
        <Button
          variant="secondary"
          onClick={() => {
            setLimit(limit + PAGE);
          }}
        >
          {`הצגת עוד (נותרו ${left.toLocaleString('he-IL')})`}
        </Button>
      )}
    </>
  );
}

/**
 * The unified inbox on /admin (#517): everything that waits for this user's decision in one
 * list. `null` means it could not be read, which must not look like an empty list.
 */
export function Inbox({ inbox }: { inbox: InboxData | null }) {
  if (inbox && !inbox.types.length) return null;
  return (
    <section aria-label="ממתין לטיפול">
      <h2>ממתין לטיפול</h2>
      {inbox ? (
        <List {...inbox} />
      ) : (
        <Notice tone="error" title="לא הצלחנו לטעון את רשימת הממתינים.">
          אפשר לרענן את הדף, או להיכנס למסכים שלמטה.
        </Notice>
      )}
    </section>
  );
}
