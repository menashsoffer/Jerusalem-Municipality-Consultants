import { formatAmount, setAmount, useAmount } from '../../../lib/shortlist-amount.ts';
import styles from './catalog.module.css';

/** The optional estimated amount of the request; the route is checked later, in the request. */
export function AmountField() {
  const amount = useAmount();
  return (
    <div className={styles.amount}>
      <label htmlFor="shortlist-amount">סכום משוער בש״ח</label>
      <input
        id="shortlist-amount"
        type="text"
        inputMode="numeric"
        dir="ltr"
        autoComplete="off"
        aria-describedby="shortlist-amount-note"
        value={formatAmount(amount)}
        onChange={(event) => {
          setAmount(event.target.value);
        }}
      />
      <small id="shortlist-amount-note">המסלול ייבדק בבקשה, לפי הסכום</small>
    </div>
  );
}
