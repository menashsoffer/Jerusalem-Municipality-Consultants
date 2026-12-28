import { useState } from 'react';
import { Link } from 'react-router';

import { Button } from '../../../ui/button.tsx';
import { Icon, type IconName } from '../../../ui/icon.tsx';
import { Notice } from '../../../ui/notice.tsx';
import type { Inbox as InboxData, InboxItem, InboxType } from '../api/inbox.ts';
import { nameText, proposalText, shortDay, TYPES } from '../model/wording.ts';
import styles from './inbox.module.css';

/** Rows shown at first, so the screen opens calm, and rows that "עוד" adds. */
const FIRST = 6;
const MORE = 25;

function Row({ item }: { item: InboxItem }) {
  const type = TYPES[item.type];
  return (
    <li className={styles.row}>
      <span className={styles.mark}>
        <Icon name={type.icon} />
        <span className={styles.srOnly}>{type.one}</span>
      </span>
      <Link to={type.to} className={styles.name}>
        <bdi>{nameText(item)}</bdi>
      </Link>
      <span className={styles.proposal}>
        <bdi>{proposalText(item)}</bdi>
      </span>
      <span className={styles.since}>
        <span className={styles.srOnly}>ממתין מ-</span>
        {shortDay(item.since)}
      </span>
      <Icon name="open" className={styles.open} />
    </li>
  );
}

interface FilterProps {
  label: string;
  icon?: IconName;
  count: number;
  pressed: boolean;
  onPress: () => void;
}

function Filter({ label, icon, count, pressed, onPress }: FilterProps) {
  return (
    <li>
      <Button variant="plain" className={styles.filter} aria-pressed={pressed} onClick={onPress}>
        {icon && <Icon name={icon} />}
        <span className={styles.label}>{label}</span>{' '}
        <bdi className={styles.count}>{count.toLocaleString('he-IL')}</bdi>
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
          icon={TYPES[type].icon}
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
  const [limit, setLimit] = useState(FIRST);
  if (!items.length) return <p className={styles.none}>הכל טופל.</p>;
  const matching = chosen ? items.filter((item) => item.type === chosen) : items;
  const choose = (type: InboxType | null) => {
    setChosen(type);
    setLimit(FIRST);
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
          variant="quiet"
          icon="plus"
          onClick={() => {
            setLimit(limit + MORE);
          }}
        >
          {`עוד ${left.toLocaleString('he-IL')}`}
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
