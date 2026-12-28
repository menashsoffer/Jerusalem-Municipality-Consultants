import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { followUps, inBotVoice, voiceReport } from '../voice.ts';

describe('follow-up suggestions', () => {
  it('reads the marked lines only', () => {
    assert.deepEqual(followUps('תשובה\n- שורה\n» תבדוק את הסף\n>> מי עוד?'), [
      'תבדוק את הסף',
      'מי עוד?',
    ]);
  });

  // Real suggestions from the site's log, 27-28.12.2026.
  it('finds the bot asking the user', () => {
    for (const text of [
      'רוצה שאבדוק מסלול לסכום מסוים לפי הסף הזה?',
      'רוצה לבדוק את מצב הסף החודשי או בקשות הקטגוריה?',
      'האם להכין בקשת התקשרות בסכום הזה?',
      'להציג את הרישום במאגרים של ספק מסוים מתוך הרשימה?',
      'איזה ספק היית רוצה שאציג?',
    ]) {
      assert.ok(inBotVoice(text), text);
    }
  });

  it('accepts what the user would write', () => {
    for (const text of [
      'תבדוק את מצב הסף החודשי',
      'תכין בקשת התקשרות על 300,000 ש"ח',
      'מה מחכה לי?',
      'לאיזה מאגר הספק רשום?',
      'תציג את הבקשות שאושרו',
      'האם הספק רשום במאגר?',
    ]) {
      assert.ok(!inBotVoice(text), text);
    }
  });

  it('counts and marks them in the report', () => {
    const report = voiceReport(['תציג את הסף', 'רוצה עוד?']);
    assert.equal(report, '\nהצעות המשך: 2, מהן בלשון הבוט: 1\n✓ תציג את הסף\n✗ רוצה עוד?');
  });
});
