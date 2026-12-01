import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { controls, runtimeLayer } from '../aria.ts';

const TREE = [
  '- main:',
  '  - heading "בקשות התקשרות" [level=1]',
  '  - paragraph: טקסט שאינו רכיב',
  '  - link "איתור ספקים":',
  "    - /url: '#/catalog'",
  '  - link "בית":',
  '    - /url: "#/"',
  '    - text: ""',
  `  - 'button "לטיפול: 2 \\"ממתינים\\""'`,
  '  - tablist:',
  '    - tab "פרטים" [selected]',
  '  - radiogroup "ערוץ":',
  '    - radio "דוא\\"ל"',
  '  - searchbox "חיפוש ספק"',
  '  - checkbox',
].join('\n');

describe('controls', () => {
  it('keeps headings, links with their targets, buttons and fields in order', () => {
    assert.deepEqual(controls(TREE), [
      { role: 'heading', name: 'בקשות התקשרות', level: 1 },
      { role: 'link', name: 'איתור ספקים', url: '#/catalog' },
      { role: 'link', name: 'בית', url: '#/' },
      { role: 'button', name: 'לטיפול: 2 "ממתינים"' },
      { role: 'tab', name: 'פרטים' },
      { role: 'radio', name: 'דוא"ל' },
      { role: 'searchbox', name: 'חיפוש ספק' },
      { role: 'checkbox', name: '' },
    ]);
  });

  it('gives a url only to the link right above it', () => {
    assert.deepEqual(controls(['- button "x"', '- /url: "#/a"'].join('\n')), [
      { role: 'button', name: 'x' },
    ]);
  });
});

describe('runtimeLayer', () => {
  it('groups the trees by name and device, and skips other files', () => {
    const layer = runtimeLayer([
      { path: 'e2e/screens/baseline/screens-phone/home.aria.yml', text: '- button "א"' },
      { path: 'e2e/screens/baseline/screens-desktop/home.aria.yml', text: '- button "ב"' },
      { path: 'e2e/screens/baseline/screens-desktop/home.png', text: '' },
    ]);
    assert.deepEqual(
      [...layer],
      [
        [
          'home',
          {
            phone: [{ role: 'button', name: 'א' }],
            desktop: [{ role: 'button', name: 'ב' }],
          },
        ],
      ],
    );
  });
});
