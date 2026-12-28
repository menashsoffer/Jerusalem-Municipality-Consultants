// The words of deciding several waiting items together (#517).
import { BULK_MAX, type InboxItem, type Outcome } from '../api/inbox.ts';

const items = (n: number) => (n === 1 ? 'פריט אחד' : `${n.toLocaleString('he-IL')} פריטים`);

/** The rows "select all" marks: those on screen that may be decided together, up to the limit. */
export const bulkRows = (shown: readonly InboxItem[]) =>
  shown.filter((item) => item.bulk).slice(0, BULK_MAX);

export const question = (accept: boolean, n: number) => `${accept ? 'לאשר' : 'לדחות'} ${items(n)}?`;

/** What the decision leads to, one sentence per type that needs it. */
export function consequence(accept: boolean, chosen: readonly InboxItem[]): string {
  const has = (type: InboxItem['type']) => chosen.some((item) => item.type === type);
  if (accept) return has('identifier') ? 'מזהה שאושר נחשב מאומת, כל עוד יש מנהל מערכת יחיד.' : '';
  return has('kind') ? 'סוג שנדחה לא יוצע שוב לאותו ספק.' : '';
}

const SKIPPED: Readonly<Partial<Record<Outcome, string>>> = {
  already_decided: 'כבר טופלו',
  one_by_one: 'צריך לבדוק אחד אחד',
  taken: 'המזהה שייך לספק אחר',
  failed: 'לא נשמרו, אפשר לנסות שוב',
};

export interface Summary {
  readonly tone: 'success' | 'warning';
  readonly title: string;
  readonly detail: string;
}

/** How many succeeded, and how many were skipped and why. */
export function summary(accept: boolean, outcomes: readonly Outcome[]): Summary {
  const count = (outcome: Outcome) => outcomes.filter((o) => o === outcome).length;
  const done = count('done') + count('sent');
  const verb = done === 1 ? (accept ? 'אושר' : 'נדחה') : accept ? 'אושרו' : 'נדחו';
  const sent = count('sent') ? [`${String(count('sent'))} נשלחו לאישור מנהל`] : [];
  const skipped = Object.entries(SKIPPED)
    .map(([outcome, text]) => ({ n: count(outcome as Outcome), text }))
    .filter(({ n }) => n > 0)
    .map(({ n, text }) => `${text}: ${String(n)}`);
  return {
    tone: skipped.length ? 'warning' : 'success',
    title: done ? `${verb} ${items(done)}.` : 'אף פריט לא השתנה.',
    detail: [...sent, ...skipped].join(' · '),
  };
}
