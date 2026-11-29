import { SHORTLIST_MAX, toggleShortlist, useShortlist } from '../../../lib/shortlist.ts';
import { Button } from '../../../ui/button.tsx';
import styles from './supplier-row.module.css';

interface Props {
  id: string;
  name: string;
}

/** "+ לבקשה" in a result row: adds the supplier to the engagement request, or takes it out. */
export function PickButton({ id, name }: Props) {
  const picked = useShortlist();
  const isIn = picked.includes(id.toLowerCase());
  const full = !isIn && picked.length >= SHORTLIST_MAX;
  return (
    <Button
      variant={isIn ? 'secondary' : 'quiet'}
      className={styles.pick}
      data-usage="catalog.pick"
      aria-pressed={isIn}
      aria-label={isIn ? `${name} בבקשה, להוצאה` : `הוספת ${name} לבקשה`}
      disabled={full}
      onClick={() => {
        toggleShortlist(id.toLowerCase());
      }}
    >
      {isIn ? 'נוסף ✓' : '+ לבקשה'}
    </Button>
  );
}
