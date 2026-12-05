// The answer format: bold, lists, named in-site links, supplier lines and follow-ups; never HTML.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { inlines, readAnswer } from '../model/answer-blocks.ts';

const A = '10000000-0000-4000-8000-00000000000a';
const B = '10000000-0000-4000-8000-00000000000b';

describe('answer inlines', () => {
  it('reads bold and named in-site links', () => {
    assert.deepEqual(inlines('נמצא **ספק** ב[איתור ספקים](#/catalog).'), [
      { kind: 'text', text: 'נמצא ' },
      { kind: 'strong', text: 'ספק' },
      { kind: 'text', text: ' ב' },
      { kind: 'link', href: '#/catalog', label: 'איתור ספקים' },
      { kind: 'text', text: '.' },
    ]);
  });

  it('names a bare path instead of showing it', () => {
    assert.deepEqual(inlines(`ראו #/catalog ו-#/supplier/${A}`), [
      { kind: 'text', text: 'ראו ' },
      { kind: 'link', href: '#/catalog', label: 'איתור ספקים' },
      { kind: 'text', text: ' ו-' },
      { kind: 'link', href: `#/supplier/${A}`, label: 'דף הספק' },
    ]);
  });

  it('links the home page "#/" when it is named', () => {
    assert.deepEqual(inlines('אפשר לבדוק [מה מחכה לי](#/), או [הקטלוג](#/catalog).'), [
      { kind: 'text', text: 'אפשר לבדוק ' },
      { kind: 'link', href: '#/', label: 'מה מחכה לי' },
      { kind: 'text', text: ', או ' },
      { kind: 'link', href: '#/catalog', label: 'הקטלוג' },
      { kind: 'text', text: '.' },
    ]);
  });

  it('leaves outside links and HTML as plain text', () => {
    const line = '[x](https://example.com) <script>alert(1)</script> <a href="//evil">x</a>';
    assert.deepEqual(inlines(line), [{ kind: 'text', text: line }]);
  });
});

describe('answer blocks', () => {
  it('groups supplier lines, even with blank lines between them', () => {
    const answer = readAnswer(
      `נמצאו 2 ספקים\n\n- [אלף](#/supplier/${A})\n\n[בית](#/supplier/${B})`,
    );
    assert.deepEqual(answer.blocks[1], {
      kind: 'suppliers',
      suppliers: [
        { id: A, label: 'אלף' },
        { id: B, label: 'בית' },
      ],
    });
  });

  it('drops backticks around a path, as in the answer from 1.12.2026', () => {
    const answer = readAnswer(`אפשר לפתוח את דף הספק:\n\`#/supplier/${A}\`.`);
    assert.deepEqual(answer.blocks[1], {
      kind: 'suppliers',
      suppliers: [{ id: A, label: 'דף הספק' }],
    });
  });

  it('reads lists, paragraphs and follow-up questions', () => {
    const answer = readAnswer('שורה\nהמשך\n\n- א\n- ב\n» מה עוד?\n>> ועוד?');
    assert.equal(answer.blocks.length, 2);
    assert.deepEqual(answer.blocks[0], {
      kind: 'paragraph',
      inlines: [
        { kind: 'text', text: 'שורה' },
        { kind: 'text', text: '\n' },
        { kind: 'text', text: 'המשך' },
      ],
    });
    assert.equal(answer.blocks[1]?.kind, 'list');
    assert.deepEqual(answer.followUps, ['מה עוד?', 'ועוד?']);
  });

  it('returns nothing for an empty answer', () => {
    assert.deepEqual(readAnswer(''), { blocks: [], followUps: [] });
  });
});
