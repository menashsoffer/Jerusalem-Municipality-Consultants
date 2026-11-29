import { useState, type ReactNode } from 'react';
import { Button } from '../../../ui/button.tsx';
import styles from './answers.module.css';

const PANEL = 'catalog-more-filters';

interface Props {
  /** How many detailed filters are set, shown in the button's name. */
  count: number;
  children: ReactNode;
}

/** The detailed filters, hidden until "עוד מסננים" is pressed. */
export function MoreFilters({ count, children }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className={styles.moreRow}>
        <Button
          variant="secondary"
          data-usage="catalog.filters-open"
          aria-expanded={open}
          aria-controls={PANEL}
          onClick={() => {
            setOpen(!open);
          }}
        >
          עוד מסננים
          {count > 0 && ` (${String(count)})`}
        </Button>
      </div>
      <div id={PANEL} hidden={!open} className={styles.panel}>
        {open && children}
      </div>
    </>
  );
}
