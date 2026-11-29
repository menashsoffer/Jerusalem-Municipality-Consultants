// The answer is split into text and in-site links only; it is never read as HTML.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { answerParts } from '../model/answer-parts.ts';

describe('answer parts', () => {
  it('turns an in-site path into a link and keeps the rest as text', () => {
    assert.deepEqual(answerParts('ראו בעמוד #/catalog, שם יש חיפוש.'), [
      { kind: 'text', text: 'ראו בעמוד ' },
      { kind: 'link', href: '#/catalog' },
      { kind: 'text', text: ', שם יש חיפוש.' },
    ]);
  });

  it('keeps a supplier page path whole', () => {
    const id = '10000000-0000-4000-8000-000000000001';
    assert.deepEqual(answerParts(`#/supplier/${id}`), [{ kind: 'link', href: `#/supplier/${id}` }]);
  });

  it('leaves outside links and HTML as plain text', () => {
    const answer = 'https://example.com/x <script>alert(1)</script> <a href="//evil">x</a>';
    assert.deepEqual(answerParts(answer), [{ kind: 'text', text: answer }]);
  });

  it('returns nothing for an empty answer', () => {
    assert.deepEqual(answerParts(''), []);
  });
});
