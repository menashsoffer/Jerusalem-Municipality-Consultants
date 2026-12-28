// The line every guide page carries about where the content comes from (Menash, 27.12.2026:
// everything is shown, and what was not checked is marked).
import { Icon } from '../../ui/icon.tsx';
import styles from './guide.module.css';

export function GuideSource({ brief }: { brief: boolean }) {
  if (brief) {
    return (
      <p className={styles.source}>
        <Icon name="info" />
        <span>לפי &quot;הכלי המחשובי&quot; של החשבות, מרץ 2023. עוד לא נבדק מול המצב היום.</span>
      </p>
    );
  }
  return (
    <p className={styles.source}>
      <Icon name="info" />
      <span>
        התוכן לקוח מ&quot;הכלי המחשובי&quot; של החשבות, גרסת 19.3.2023. הסכומים והקישורים עוד לא
        נבדקו מול המצב היום, ופריט שלא אומת מסומן &quot;לא אומת&quot;. לפני פעולה בסכום גבולי בודקים
        מול החשבות.
      </span>
    </p>
  );
}
