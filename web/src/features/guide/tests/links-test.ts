import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { GuideLink } from '../api/guide.ts';
import { nextProcesses, shownLinks } from '../model/links.ts';
import { step } from './fixture.ts';

const link = (kind: string, url: string | null, process_id: number | null = null): GuideLink => ({
  step_id: 1,
  kind,
  url,
  process_id,
});
const labels = (links: GuideLink[], kind = 'step') =>
  shownLinks(links, step(1, [1, 1], { kind })).map((shown) => shown.label);

describe('links of a walk screen', () => {
  it('names each kind in a word or two', () => {
    assert.deepEqual(labels([link('document', 'https://sp.test/a')]), ['לטופס']);
    assert.deepEqual(labels([link('internal', 'https://in.test/')]), ['למערכת']);
    assert.deepEqual(labels([link('internal', 'https://in.test/')], 'signatures'), [
      'לחיתום דיגיטלי',
    ]);
    assert.deepEqual(labels([link('external', 'https://x.test/')]), ['לאתר']);
  });

  it('takes the name of a file of the city portal when it is in Hebrew', () => {
    const url = (name: string) => link('portal', `https://city.test/docs/${name}`);
    assert.deepEqual(labels([url(encodeURIComponent('נוהל רכש.pdf'))]), ['נוהל רכש']);
    assert.deepEqual(labels([url('file.pdf')]), ['לפורטל העירוני']);
    assert.deepEqual(labels([url('%E0%A4%A')]), ['לפורטל העירוני']);
  });

  it('numbers links of the same name, shows an address once, and drops a wrong one', () => {
    const links = [
      link('document', 'https://sp.test/a'),
      link('document', 'https://sp.test/a'),
      link('document', 'https://sp.test/b'),
      link('external', 'mailto:http://bad.test'),
      link('process', null, 2),
    ];
    assert.deepEqual(labels(links), ['לטופס 1', 'לטופס 2']);
    assert.deepEqual(nextProcesses([...links, link('process', null, 2)], 1), [2]);
  });

  it('says which links open only inside the municipality', () => {
    const shown = shownLinks(
      [link('internal', 'https://in.test/'), link('document', 'https://sp.test/a')],
      step(1, [1, 1]),
    );
    assert.deepEqual(
      shown.map((one) => [one.inside, one.document]),
      [
        [true, false],
        [false, true],
      ],
    );
  });
});
