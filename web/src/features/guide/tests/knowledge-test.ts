import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { knowledgeOf, stepText, tidy } from '../model/knowledge.ts';

const TIERS = [
  ":עד 14700 ש''ח חתימות",
  'מנהל חשבונות מנהלי מנהל/ ס. מנהל אגף',
  ":מעל 40000 ש''ח , חתימות",
  'מנהל חשבונות מנהלי , מנהל/ ס מנהל אגף , חשב,גזבר, ראש העיר',
  '---',
  'לחיתום דיגיטלי לחץ כן',
  'סבב חתימות על הזמנת עבודה של מנהל האגף ומנהל חשבונות מינהלי:',
].join('\n');

describe('added knowledge of a guide step', () => {
  it('reads who signs in order, without the letters and the Excel buttons', () => {
    const text = 'לחיתום דיגיטלי לחץ כן\n\nסבב החתימות לפי הסדר הבא:\nא. מנהל/ ס. מנהל אגף\nב. חשב';
    assert.deepEqual(knowledgeOf(text), {
      kind: 'signers',
      people: ['מנהל/ס. מנהל אגף', 'חשב'],
      ordered: true,
    });
  });

  it('reads the signers of every amount', () => {
    assert.deepEqual(knowledgeOf(TIERS), {
      kind: 'tiers',
      tiers: [
        { label: 'עד 14,700 ש"ח', people: ['מנהל חשבונות מנהלי', 'מנהל/ס. מנהל אגף'] },
        {
          label: 'מעל 40,000 ש"ח',
          people: ['מנהל חשבונות מנהלי', 'מנהל/ס מנהל אגף', 'חשב', 'גזבר', 'ראש העיר'],
        },
      ],
    });
  });

  it('does not number two signers when the source gives no order', () => {
    const text = 'סבב חתימות על הזמנת עבודה של מנהל האגף ומנהל חשבונות מינהלי:';
    assert.deepEqual(knowledgeOf(text), {
      kind: 'signers',
      people: ['מנהל האגף', 'מנהל חשבונות מינהלי'],
      ordered: false,
    });
  });

  it('reads a list, an example and a titled remark', () => {
    assert.deepEqual(knowledgeOf('מסמכים נדרשים:\nא. חוזה\nב.פרוטוקול'), {
      kind: 'list',
      title: 'מסמכים נדרשים',
      items: ['חוזה', 'פרוטוקול'],
    });
    assert.deepEqual(knowledgeOf('כגון:\n: אמן , מרצה'), {
      kind: 'text',
      title: 'לדוגמה',
      text: 'אמן, מרצה',
    });
    assert.deepEqual(knowledgeOf('הזמנה דחופה:\nלפני הוועדה'), {
      kind: 'text',
      title: 'הזמנה דחופה',
      text: 'לפני הוועדה',
    });
  });

  it('keeps the rest of a remark that also speaks of a button', () => {
    assert.deepEqual(knowledgeOf('לקבלת הטופס לחץ על כן. יש לתעד את הפניה'), {
      kind: 'text',
      title: 'טוב לדעת',
      text: 'יש לתעד את הפניה',
    });
  });

  it('has nothing to show for a missing text or one that is only about a button', () => {
    assert.equal(knowledgeOf(null), null);
    assert.equal(knowledgeOf('לקבלת הטופס לחץ כן'), null);
  });

  it('writes thousands with a comma and leaves written ones alone', () => {
    assert.equal(tidy('14700 , 40,000'), '14,700, 40,000');
  });
});

describe('text of a guide step', () => {
  it('takes the first line as the heading', () => {
    assert.deepEqual(stepText('מעל 14700\nוועדה'), {
      head: 'מעל 14,700',
      more: 'וועדה',
      list: null,
    });
  });

  it('takes lettered lines as a list, and signers as signers', () => {
    assert.deepEqual(stepText('יש לצרף:\nא. חוזה\nב. טופס\nבהקדם'), {
      head: 'יש לצרף',
      more: 'בהקדם',
      list: { kind: 'list', title: '', items: ['חוזה', 'טופס'] },
    });
    assert.deepEqual(stepText('סבב חתימות -\nא. מנהל\nב. חשב').list, {
      kind: 'signers',
      people: ['מנהל', 'חשב'],
      ordered: true,
    });
    assert.equal(stepText('א. חוזה\nב. טופס').head, 'מה עושים בשלב הזה?');
  });
});
