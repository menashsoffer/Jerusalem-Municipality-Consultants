import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatReport } from '../report.ts';
import type { ReportEntry } from '../report.ts';

function entry(kind: string, model: string, input: number): ReportEntry {
  const usage = { input, cachedInput: 0, output: 100_000 };
  return { kind, model, result: 'pass', missing: [], usage };
}

const entries: ReportEntry[] = [
  entry('answerable', 'claude-haiku-5-5', 900_000),
  { ...entry('answerable', 'claude-haiku-5-5', 100_000), result: 'fail' },
  entry('answerable', 'claude-sonnet-5-5', 500_000),
  entry('not_on_site', 'claude-sonnet-5-5', 500_000),
];

const expected = [
  'kind         passed  total  accuracy',
  'answerable   2       3      66.7%',
  'not_on_site  1       1      100.0%',
  '',
  'model              tokens   cost',
  'claude-haiku-5-5   1200000  $0.200000',
  'claude-sonnet-5-5  1200000  $4.000000',
].join('\n');

describe('formatReport', () => {
  it('matches the fixed expected table', () => {
    assert.equal(formatReport(entries), expected);
  });

  it('handles an empty list without NaN', () => {
    const out = formatReport([]);
    assert.equal(out, 'kind  passed  total  accuracy\n\nmodel  tokens  cost');
    assert.ok(!out.includes('NaN'));
  });
});
