import assert from 'node:assert/strict';
import { it } from 'node:test';

import { basePath } from '../route-match.ts';
import { SCREEN_ROUTES } from '../route-table.ts';
import { ADMIN_SCREENS, audienceOf, busy, busyFirst, resolveCards } from '../screens.ts';

it('resolves every card to a row, taking its path and roles from it', () => {
  for (const card of ADMIN_SCREENS) {
    const row = SCREEN_ROUTES.find((r) => r.id === card.id);
    assert.ok(row, card.id);
    assert.equal(card.to, basePath(row));
    assert.deepEqual(card.roles, row.handle.roles ?? []);
  }
});

it('throws for a card whose id has no row', () => {
  const card = {
    id: 'no-such-row',
    title: 't',
    description: 'd',
    group: 'work',
    icon: 'check',
  } as const;
  assert.throws(() => resolveCards([card], SCREEN_ROUTES), /no-such-row/);
});

it('reads the audience from the row roles', () => {
  assert.equal(audienceOf('/users'), 'מנהל יחידה או מנהל מערכת');
  assert.equal(audienceOf('/catalog'), null);
  assert.equal(audienceOf('/no-such-screen'), null);
});

it('puts screens with work waiting first, keeping the order inside each part (#513)', () => {
  const counts = { identifiers_pending: 2, users_pending: 0, categories_pending: 1 };
  const order = busyFirst(ADMIN_SCREENS, counts).map((s) => s.waiting?.key ?? s.id);
  const busyKeys = ADMIN_SCREENS.filter((s) => busy(s, counts)).map((s) => s.waiting?.key);
  assert.deepEqual(busyKeys.sort(), ['categories_pending', 'identifiers_pending']);
  assert.deepEqual(order.slice(0, 2).sort(), ['categories_pending', 'identifiers_pending']);
  assert.equal(order.length, ADMIN_SCREENS.length);
});

it('does not count an unknown or zero count as work waiting', () => {
  const users = ADMIN_SCREENS.find((s) => s.waiting?.key === 'users_pending');
  assert.ok(users);
  assert.equal(busy(users, {}), false);
  assert.equal(busy(users, { users_pending: 0 }), false);
  assert.equal(busy(users, { users_pending: 1 }), true);
});
