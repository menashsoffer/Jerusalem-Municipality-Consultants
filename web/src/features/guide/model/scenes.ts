// Which illustration suits a process or a step (issue #504). The pictures decorate: the text
// beside them always says the same thing, so a loose match is harmless.
import type { GuideStep } from '../api/guide.ts';

const COVERS: Readonly<Record<string, string>> = {
  'רכישת טובין': 'catalog',
  'הצעות מחיר לטובין': 'offers',
  'התקשרות עם תאגידים עירוניים': 'city',
  'התקשרות עם מינהלים קהילתיים': 'house',
  'ועדה למסירת עבודות דחופות': 'urgent',
  'הצעות מחיר קניית שירות': 'offers',
  'יציאה לתיחור מתוך מאגר': 'expert',
  'הליך יציאה למאגר': 'book',
  'יועץ מומחה שלא מתוך מאגר': 'expert',
  'פקודות יומן': 'ledger',
  'אומן הפקה אומנותית': 'artist',
  'פתיחת ספק חדש': 'newcomer',
  'פעולות משותפות ומיזמים משותפים': 'puzzle',
  'תנאים מיוחדים או חוזה חדש': 'contract',
  תשלום: 'pay',
  'ספק יחיד': 'star',
  'סוגי דרישות תשלום': 'money',
  תמיכות: 'support',
  חסויות: 'gift',
};

export const coverOf = (title: string): string => COVERS[title] ?? 'contract';

/** The first rule that matches wins, so the narrow ones come first. */
const RULES: readonly (readonly [RegExp, string])[] = [
  [/^כן/u, 'approve'],
  [/^לא$/u, 'choose'],
  [/חתימ|החתמת/u, 'sign'],
  [/מכרז/u, 'tender'],
  [/ועדה|דיון|שולחן עגול/u, 'committee'],
  [/הצעות? מחיר|השוואת|תיחור/u, 'offers'],
  [/שובר|העברת תשלום|תשלום לספק|הוראת תשלום/u, 'pay'],
  [/דחופה|דחוף|תוך \d+ ימים/u, 'urgent'],
  [/תקציב|שריון|אומדן|עלות/u, 'budget'],
  [/אספק|קטלוג|פריט|מחסן|רכישות קודמות/u, 'catalog'],
  [/חוזה|הסכם/u, 'contract'],
  [/ביצוע השי?רות/u, 'service'],
  [/נוהל|תבחינים|תנאי סף|חוזר מנכ/u, 'book'],
  [/אישור|מאשר|פטור/u, 'approve'],
  [/העברה|מעביר|שליחת|שליחה|פרסום|פניה|פנייה/u, 'send'],
  [/מערכת|ממוחשב/u, 'computer'],
  [/חשבונית|דרישת תשלום|חשבון/u, 'money'],
  [/יועץ|יי?עוץ/u, 'expert'],
  [/טופס|מילוי|נספח|מסמכ|הכנת|הזמנת עבודה/u, 'form'],
  [/עוסק|חברות|עמותה|אדם פרטי|ספק/u, 'newcomer'],
  [/רפרנט|מנהל|אגף/u, 'talk'],
];

const KIND_SCENES: Readonly<Record<string, string>> = {
  end: 'finish',
  signatures: 'sign',
  amount_tier: 'money',
};

const AMOUNT = /ש"ח|\d{2},?\d{3}/u;

/** True when a fork asks for the amount: every option names a sum. */
export function asksAmount(options: readonly GuideStep[]): boolean {
  return options.length > 1 && options.every((s) => AMOUNT.test(s.body));
}

export function sceneOf(step: GuideStep, options: readonly GuideStep[] = []): string {
  const fixed = KIND_SCENES[step.kind] ?? (asksAmount(options) ? 'money' : undefined);
  if (fixed) return fixed;
  const rule = RULES.find(([words]) => words.test(step.body));
  if (rule) return rule[1];
  if (options.length > 1) return 'choose';
  return step.kind === 'reference' ? 'book' : 'form';
}

const LAST_TIER = 5;
/** The picture of an option: for amounts, a pile that grows from one option to the next. */
export function optionScene(options: readonly GuideStep[], at: number): string {
  const step = options[at];
  if (!step) return 'form';
  return asksAmount(options) ? `tier-${String(Math.min(at + 1, LAST_TIER))}` : sceneOf(step);
}
