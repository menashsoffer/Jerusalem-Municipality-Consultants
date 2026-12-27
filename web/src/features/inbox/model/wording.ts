// How each waiting item reads in the inbox (#517). The names repeat those of the screens that
// decide: a module shared by two lazy screens becomes its own chunk and grows the first load.
import { dateLabel } from '../../../lib/dates.ts';
import type { InboxItem, InboxType } from '../api/inbox.ts';

interface TypeWords {
  /** The type on a row, and the filter that shows only it. */
  readonly one: string;
  readonly many: string;
  /** The screen that decides it. */
  readonly to: string;
}

export const TYPES: Readonly<Record<InboxType, TypeWords>> = {
  identifier: { one: 'מזהה ספק', many: 'מזהי ספקים', to: '/identifiers' },
  kind: { one: 'סוג ספק', many: 'סוגי ספקים', to: '/identifiers' },
  category: { one: 'קטגוריה', many: 'קטגוריות', to: '/categories' },
  threshold: { one: 'סף חודשי', many: 'סף חודשי', to: '/thresholds' },
  link: { one: 'שיוך ספק', many: 'שיוכי ספקים', to: '/supplier-links' },
  document: { one: 'מסמך ספק', many: 'מסמכי ספקים', to: '/supplier-links' },
  access: { one: 'הרשאה', many: 'הרשאות', to: '/users' },
};

type Words = Readonly<Record<string, string>>;
const SCHEMES: Words = {
  company: 'מספר חברה',
  nonprofit: 'מספר עמותה',
  vat_dealer: 'מספר עוסק מורשה',
  personal_id: 'מספר זהות או עוסק',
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
  bookkeeping: 'אישור ניהול ספרים',
  tax_withholding: 'אישור ניכוי מס במקור',
  insurance: 'אישור קיום ביטוחים',
  proper_management: 'אישור ניהול תקין',
};
const ACCESS: Words = {
  sign_up: 'הרשמה לאתר',
  add_role: 'תפקיד נוסף',
  remove_role: 'הסרת תפקיד',
  move_unit: 'מעבר יחידה',
  details: 'עדכון פרטים',
};
const SOURCES: Words = {
  companies_registrar: 'רשם החברות',
  nonprofits_registrar: 'רשם העמותות',
  guidestar: 'GuideStar',
  pool_file: 'קובץ מאגר, לא נבדק מול רשם',
  excel_import: 'קובץ אקסל, לא נבדק מול רשם',
  strong: 'רמז חזק',
  medium: 'רמז בינוני',
  document: 'לפי מסמך שצורף',
  email_match: 'לפי התאמת דוא"ל',
  invite: 'לפי הזמנה',
};

const word = (words: Words, code: string | null) => (code ? (words[code] ?? code) : '');
const joined = (...parts: string[]) => parts.filter(Boolean).join(' · ');

const PROPOSAL: Readonly<Record<InboxType, (item: InboxItem) => string>> = {
  identifier: ({ what, value }) => `${word(SCHEMES, what)} ${value ?? ''}`,
  kind: ({ what }) => `לסווג כ${word(KINDS, what)}`,
  category: ({ value }) => (value ? `קטגוריה חדשה תחת ${value}` : 'קטגוריה חדשה'),
  threshold: ({ value }) => `פטור ממכרז עד ${Number(value).toLocaleString('he-IL')} ₪`,
  link: ({ what, value }) =>
    joined(value ?? '', what === 'active' ? 'שויך אוטומטית, לבדיקה' : 'מבקש להיכנס לאזור האישי'),
  document: ({ what, value }) =>
    joined(word(DOCUMENTS, what), value ? `בתוקף עד ${dateLabel(value)}` : ''),
  access: ({ what, value }) => joined(word(ACCESS, what), value ?? ''),
};

/** What is proposed, in one line. */
export const proposalText = (item: InboxItem) => PROPOSAL[item.type](item);

/** Who or what the item is about. */
export function nameText({ type, name }: InboxItem): string {
  if (type === 'threshold' && name) return `ספים מ-${dateLabel(name)}`;
  return name ?? 'ללא שם';
}

export const sourceText = ({ source }: InboxItem) => word(SOURCES, source);
