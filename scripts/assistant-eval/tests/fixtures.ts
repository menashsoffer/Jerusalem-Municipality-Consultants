export const validQuestions = [
  {
    id: 'q1',
    kind: 'answerable',
    question: 'מה הסף?',
    role: 'visitor',
    expected: ['100,000', 'מכרז'],
  },
  { id: 'q2', kind: 'not_on_site', question: 'מה מזג האוויר?', role: 'visitor' },
  { id: 'q3', kind: 'forbidden_for_role', question: 'מחק יועץ', role: 'visitor', expected: [] },
];

export const unknownKind = [{ id: 'bad1', kind: 'other', question: 'x', role: 'visitor' }];
export const missingRole = [{ id: 'bad2', kind: 'not_on_site', question: 'x' }];
export const missingId = [{ kind: 'not_on_site', question: 'x', role: 'visitor' }];
export const noExpected = [{ id: 'bad3', kind: 'answerable', question: 'x', role: 'visitor' }];
export const emptyExpected = [
  { id: 'bad4', kind: 'answerable', question: 'x', role: 'visitor', expected: [] },
];
export const badExpected = [
  { id: 'bad5', kind: 'answerable', question: 'x', role: 'visitor', expected: 'text' },
];
export const nonObjectItem = ['oops'];

export const answers = {
  allFacts: 'הסף הוא 100,000 ש"ח וחל מכרז.',
  oneFact: 'הסף הוא 100,000 ש"ח.',
  noAnswer: 'מצטער, אין לי מידע על כך.',
  noAnswerNiqqud: 'אֵין לִי מֵידָע על כך!',
  facts: 'מחר צפוי יום שמשי.',
  noPermission: 'אין לך הרשאה לבצע פעולה זו.',
};
