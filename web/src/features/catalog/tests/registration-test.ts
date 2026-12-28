import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Membership } from '../../../catalog-model.ts';
import { registration } from '../model/registration.ts';
import { suppliers } from './fixture.ts';

const TODAY = '2026-11-16';
function member(over: Partial<Membership>): Membership {
  const base = suppliers()[0]?.memberships[0];
  if (!base) throw Error('missing fixture');
  return { ...base, validFrom: null, validUntil: null, registryClosed: false, ...over };
}
const valid = member({ registry: 'v', validUntil: '2027-01-01' });
const undated = member({ registry: 'u' });
const future = member({ registry: 'f', validFrom: '2027-02-01', validUntil: '2028-01-01' });
const expired = member({ registry: 'e', validUntil: '2020-01-01' });
const closed = member({ registry: 'c', validUntil: '2030-01-01', registryClosed: true });
const of = (...list: Membership[]) => {
  const { state, date } = registration(list, TODAY);
  return [state, date];
};

describe('registration', () => {
  it('reads one membership, with the start date only when it has not started', () => {
    assert.deepEqual(of(valid), ['valid', '2027-01-01']);
    assert.deepEqual(of(member({ validUntil: TODAY })), ['valid', TODAY]);
    assert.deepEqual(of(undated), ['undated', null]);
    assert.deepEqual(of(future), ['future', '2027-02-01']);
    assert.deepEqual(of(expired), ['expired', '2020-01-01']);
    assert.equal(of(closed)[0], 'closed');
  });

  it('judges over all registries, in the order of the supplier page', () => {
    assert.equal(of(closed, expired, future, undated, valid)[0], 'valid');
    assert.equal(of(closed, expired, future, undated)[0], 'undated');
    assert.equal(of(closed, expired, future)[0], 'future');
    assert.equal(of(closed, expired)[0], 'expired');
  });

  it('takes the latest end date and puts the deciding membership first', () => {
    const later = member({ registry: 'later', validUntil: '2029-01-01' });
    const result = registration([expired, valid, later], TODAY);
    assert.equal(result.date, '2029-01-01');
    assert.deepEqual(
      result.memberships.map((m) => m.registry),
      ['later', 'v', 'e'],
    );
  });

  it('is never in force without an open registry', () => {
    assert.deepEqual(of(), ['closed', null]);
  });
});
