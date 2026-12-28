import { useState, type KeyboardEvent } from 'react';
import { Link, useSearchParams } from 'react-router';

import { Button } from '../../../ui/button.tsx';
import { Icon, type IconName } from '../../../ui/icon.tsx';
import { Notice } from '../../../ui/notice.tsx';
import {
  BULK_MAX,
  INBOX_TYPES,
  type Inbox as InboxData,
  type InboxItem,
  type InboxType,
} from '../api/inbox.ts';
import { bulkRows } from '../model/bulk.ts';
import { nameText, proposalText, shortDay, TYPES } from '../model/wording.ts';
import { BulkBar } from './bulk-bar.tsx';
import styles from './inbox.module.css';

/** Rows shown at first, so the screen opens calm, and rows that "עוד" adds. */
const FIRST = 6;
const MORE = 25;

interface RowProps {
  item: InboxItem;
  /** Given only to a row that may be decided together with others. */
  mark?: { checked: boolean; disabled: boolean; onToggle: () => void } | undefined;
}

/** The round type icon; on a row that may be marked it is also the checkbox. */
function Mark({ item, mark }: RowProps) {
  const type = TYPES[item.type];
  return (
    <span className={styles.mark}>
      <Icon name={mark?.checked ? 'check' : type.icon} />
      <span className={styles.srOnly}>{type.one}</span>
      {mark && (
        <input
          type="checkbox"
          aria-label={`סימון: ${nameText(item)}, ${proposalText(item)}`}
          checked={mark.checked}
          disabled={mark.disabled}
          onChange={mark.onToggle}
        />
      )}
    </span>
  );
}

function Row({ item, mark }: RowProps) {
  const type = TYPES[item.type];
  return (
    <li className={styles.row}>
      <Mark item={item} mark={mark} />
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

/** Up and down move between the checkboxes of the rows; space marks, as in any checkbox. */
function moveMark(event: KeyboardEvent<HTMLUListElement>) {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  const boxes = [...event.currentTarget.querySelectorAll<HTMLInputElement>('input:enabled')];
  const at = boxes.findIndex((box) => box === event.target);
  if (!step || at < 0) return;
  event.preventDefault();
  boxes[at + step]?.focus();
}

interface RowsProps {
  shown: InboxItem[];
  chosen: InboxItem[];
  onChoose: (ids: readonly string[]) => void;
}

function Rows({ shown, chosen, onChoose }: RowsProps) {
  const ids = chosen.map((item) => item.id);
  const markOf = ({ id, bulk }: InboxItem) => {
    if (!bulk) return undefined;
    const checked = ids.includes(id);
    const onToggle = () => {
      onChoose(checked ? ids.filter((other) => other !== id) : [...ids, id]);
    };
    return { checked, disabled: !checked && ids.length >= BULK_MAX, onToggle };
  };
  return (
    // The keys only move the focus between the checkboxes inside.
    // eslint-disable-next-line jsx-a11y-x/no-noninteractive-element-interactions
    <ul className={styles.rows} aria-label="פריטים שממתינים" onKeyDown={moveMark}>
      {shown.map((item) => (
        <Row key={`${item.type}-${item.id}`} item={item} mark={markOf(item)} />
      ))}
    </ul>
  );
}

interface ListProps extends InboxData {
  /** The type a link asked for. */
  first: InboxType | null;
}

function List({ types, items, first }: ListProps) {
  const [type, setType] = useState(first);
  const [limit, setLimit] = useState(FIRST);
  const [marked, setMarked] = useState<readonly string[]>([]);
  // A type whose last item was just decided has no filter left to leave it by.
  const wanted = items.some((item) => item.type === type) ? type : null;
  const matching = wanted ? items.filter((item) => item.type === wanted) : items;
  const shown = matching.slice(0, limit);
  const chosen = shown.filter((item) => item.bulk && marked.includes(item.id));
  const choose = (next: InboxType | null) => {
    setType(next);
    setLimit(FIRST);
    setMarked([]);
  };
  const left = matching.length - limit;
  return (
    <>
      <Filters types={types} items={items} chosen={wanted} onChoose={choose} />
      <BulkBar rows={bulkRows(shown)} chosen={chosen} onChoose={setMarked} />
      {items.length ? (
        <Rows shown={shown} chosen={chosen} onChoose={setMarked} />
      ) : (
        <p className={styles.none}>הכל טופל.</p>
      )}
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
 * list. `null` means it could not be read, which must not look like an empty list. A link may
 * open it on one type: `/admin?type=kind`.
 */
export function Inbox({ inbox }: { inbox: InboxData | null }) {
  const [params] = useSearchParams();
  const asked = params.get('type');
  const first = INBOX_TYPES.find((type) => type === asked) ?? null;
  if (inbox && !inbox.types.length) return null;
  return (
    <section aria-label="ממתין לטיפול">
      <h2>ממתין לטיפול</h2>
      {inbox ? (
        <List key={first} {...inbox} first={first} />
      ) : (
        <Notice tone="error" title="לא הצלחנו לטעון את רשימת הממתינים.">
          אפשר לרענן את הדף, או להיכנס למסכים שלמטה.
        </Notice>
      )}
    </section>
  );
}
