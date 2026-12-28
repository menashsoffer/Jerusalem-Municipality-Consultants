import type { GuideIndex, GuideProcess, GuideStep } from '../api/guide.ts';

/** A step at [row, column] of the chart. */
export function step(id: number, [row, col]: [number, number], extra: Partial<GuideStep> = {}) {
  return {
    id,
    row,
    col,
    kind: 'step',
    body: `שלב ${String(id)}`,
    party_id: 1,
    popup: null,
    has_amount: false,
    verification: 'extracted',
    ...extra,
  } satisfies GuideStep;
}

export const INDEX: GuideIndex = {
  parties: [
    { id: 1, name: 'החשבות', color: '#F4B183' },
    { id: 2, name: 'נבחרי ציבור', color: '#92D050' },
  ],
  processes: [
    { id: 1, title: 'תשלום', subtitle: null, hidden: false },
    { id: 2, title: 'פתיחת ספק חדש', subtitle: 'ספק שעוד לא במערכת', hidden: false },
    { id: 3, title: 'רכישת טובין', subtitle: null, hidden: true },
  ],
  menu: [
    { id: 1, menu: 'home', label: 'תשלום לספק', process_id: 1, target_menu: null, url: null },
    {
      id: 2,
      menu: 'home',
      label: 'התקשרות עם שאר ספקים',
      process_id: null,
      target_menu: 'other-suppliers',
      url: null,
    },
    {
      id: 3,
      menu: 'other-suppliers',
      label: 'חשכ"ל',
      process_id: null,
      target_menu: null,
      url: 'https://portal.test/doc.pdf',
    },
    {
      id: 4,
      menu: 'other-suppliers',
      label: 'ספק חדש',
      process_id: 2,
      target_menu: null,
      url: null,
    },
    { id: 5, menu: 'tab', label: 'רכישת טובין', process_id: 3, target_menu: null, url: null },
  ],
  supplier_documents: [
    { requirement: 'רישיון עסק', licensed_dealer: true, exempt_dealer: true, nonprofit: false },
  ],
};

/**
 * Entry 1 leads to 2; 2 branches to 3 (left column, read first) and 4; both join at 5, the end.
 * The move from 4 to 5 was not verified.
 */
export const PAYMENT: GuideProcess = {
  id: 1,
  title: 'תשלום',
  subtitle: null,
  parties: [],
  steps: [
    step(5, [9, 4], { kind: 'end', body: 'סיימת', party_id: null }),
    step(1, [1, 4], {
      kind: 'entry',
      body: 'ביצוע השרות',
      party_id: null,
      verification: 'decided',
    }),
    step(2, [3, 4], { has_amount: true, popup: 'במידה ויש יתרה שלילית' }),
    step(3, [5, 2], {
      kind: 'signatures',
      popup: 'סבב חתימות לפי הסדר:\nא. מנהל\nב. חשב',
      party_id: 2,
    }),
    step(4, [5, 6], { verification: 'unverified' }),
  ],
  transitions: [
    { from: 1, to: 2, verification: 'extracted' },
    { from: 2, to: 3, verification: 'extracted' },
    { from: 2, to: 4, verification: 'decided' },
    { from: 3, to: 5, verification: 'extracted' },
    { from: 4, to: 5, verification: 'unverified' },
    { from: 4, to: null, verification: 'unverified' },
  ],
  links: [
    { step_id: 2, kind: 'document', url: 'https://sp.test/a', process_id: null },
    { step_id: 2, kind: 'external', url: 'mailto:http://bad.test', process_id: null },
    { step_id: 5, kind: 'process', url: null, process_id: 2 },
  ],
};
