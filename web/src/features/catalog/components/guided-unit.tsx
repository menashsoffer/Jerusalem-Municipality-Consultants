import { Button } from '../../../ui/button.tsx';
import type { CountEntry } from '../model/counts.ts';
import { unitFirst } from '../model/unit-answer.ts';
import styles from './answers.module.css';

interface Props {
  /** One entry per unit (or registry without a unit) in the chosen category, largest first. */
  entries: CountEntry[];
  /** The key of the pressed entry, or an empty string for "לא משנה". */
  selected: string;
  onSelect: (key: string) => void;
  /** The user's unit id: listed first and marked, never preselected. */
  myUnitId?: string | null;
}

/** Question 2 of the guided search: "באיזו יחידה?" (spec 3.3). "לא משנה" is the default. */
export function GuidedUnit({ entries, selected, onSelect, myUnitId = null }: Props) {
  return (
    <div role="group" aria-labelledby="guided-unit-heading" className={styles.question}>
      <h3 id="guided-unit-heading">באיזו יחידה?</h3>
      <ul className={styles.units}>
        <li>
          <Button
            variant="plain"
            className={styles.unit}
            aria-pressed={selected === ''}
            onClick={() => {
              onSelect('');
            }}
          >
            לא משנה
          </Button>
        </li>
        {unitFirst(entries, myUnitId).map((entry) => (
          <li key={entry.key}>
            <Button
              variant="plain"
              className={styles.unit}
              aria-pressed={selected === entry.key}
              aria-label={`${entry.label}${entry.key === myUnitId ? ', היחידה שלי' : ''}, ${String(entry.count)} ספקים`}
              onClick={() => {
                onSelect(entry.key);
              }}
            >
              <span>{entry.label}</span>
              {entry.key === myUnitId && <span className={styles.mine}>היחידה שלי</span>}
              <bdi className={styles.count}>{entry.count.toLocaleString('he-IL')}</bdi>
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
