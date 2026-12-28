// How each waiting item reads in the inbox (#517). The names repeat those of the screens that
// decide: a module shared by two lazy screens becomes its own chunk and grows the first load.
import { dateLabel, dayOf } from '../../../lib/dates.ts';
import type { IconName } from '../../../ui/icon.tsx';
import type { InboxItem, InboxType } from '../api/inbox.ts';

interface TypeWords {
  /** What a screen reader hears on a row, beside the icon. */
  readonly one: string;
  /** The filter: one short word. */
  readonly many: string;
  readonly icon: IconName;
  /** The screen that decides it. */
  readonly to: string;
}

export const TYPES: Readonly<Record<InboxType, TypeWords>> = {
  identifier: { one: 'מזהה ספק', many: 'מזהים', icon: 'shield', to: '/identifiers' },
  kind: { one: 'סוג ספק', many: 'סוגים', icon: 'building', to: '/identifiers' },
  category: { one: 'קטגוריה', many: 'קטגוריות', icon: 'tag', to: '/categories' },
  threshold: { one: 'סף חודשי', many: 'סף', icon: 'calendar', to: '/thresholds' },
  link: { one: 'שיוך ספק', many: 'שיוכים', icon: 'mail', to: '/supplier-links' },
  document: { one: 'מסמך ספק', many: 'מסמכים', icon: 'sheet', to: '/supplier-links' },
  access: { one: 'הרשאה', many: 'הרשאות', icon: 'person', to: '/users' },
};

type Words = Readonly<Record<string, string>>;
const SCHEMES: Words = {
  company: 'ח.פ.',
  nonprofit: 'ע.ר.',
  vat_dealer: 'ע.מ.',
  personal_id: 'ת.ז. או ע.מ.',
};
const KINDS: Words = {
  company: 'חברה',
  sole_trader: 'עוסק',
  nonprofit: 'עמותה',
  partnership: 'שותפות',
  public_body: 'גוף ציבורי',
  cooperative: 'אגודה שיתופית',
};
const DOCUMENTS: Words = {
  bookkeeping: 'ניהול ספרים',
  tax_withholding: 'ניכוי מס',
  insurance: 'ביטוחים',
  proper_management: 'ניהול תקין',
};
const ACCESS: Words = {
  sign_up: 'הרשמה',
  add_role: 'תפקיד נוסף',
  remove_role: 'הסרת תפקיד',
  move_unit: 'מעבר יחידה',
  details: 'עדכון פרטים',
};

const word = (words: Words, code: string | null) => (code ? (words[code] ?? code) : '');
const joined = (...parts: string[]) => parts.filter(Boolean).join(' · ');

const PROPOSAL: Readonly<Record<InboxType, (item: InboxItem) => string>> = {
  identifier: ({ what, value }) => `${word(SCHEMES, what)} ${value ?? ''}`,
  kind: ({ what }) => `סיווג: ${word(KINDS, what)}`,
  category: ({ value }) => (value ? `חדשה תחת ${value}` : 'קטגוריה חדשה'),
  threshold: ({ value }) => `פטור עד ${Number(value).toLocaleString('he-IL')} ₪`,
  link: ({ what, value }) =>
    joined(value ?? '', what === 'active' ? 'שויך אוטומטית' : 'בקשת כניסה'),
  document: ({ what, value }) =>
    joined(word(DOCUMENTS, what), value ? `עד ${dateLabel(value)}` : ''),
  access: ({ what, value }) => joined(word(ACCESS, what), value ?? ''),
};

/** What is proposed, in a few words; the deciding screen holds the evidence. */
export const proposalText = (item: InboxItem) => PROPOSAL[item.type](item);

/** Who or what the item is about. */
export function nameText({ type, name }: InboxItem): string {
  if (type === 'threshold' && name) return `ספים מ-${dateLabel(name)}`;
  return name ?? 'ללא שם';
}

/** The day of a timestamp as "12.10.26". */
export const shortDay = (value: string) => dayOf(value).replace(/\d\d(\d\d)$/u, '$1');
