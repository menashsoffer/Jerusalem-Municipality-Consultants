// The note every guide page carries about where the content comes from (Menash, 27.12.2026:
// everything is shown, and what was not checked is marked).
import { Notice } from '../../ui/notice.tsx';

export function GuideSource() {
  return (
    <Notice tone="info" title='התוכן לקוח מ"הכלי המחשובי" של החשבות, גרסת 19.3.2023.'>
      הסכומים והקישורים עוד לא נבדקו מול המצב היום, ופריט שלא אומת מסומן &quot;לא אומת&quot;. לפני
      פעולה בסכום גבולי בודקים מול החשבות.
    </Notice>
  );
}
