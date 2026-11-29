import assert from 'node:assert/strict';
import { it } from 'node:test';

import { basePath } from '../route-match.ts';
import { SCREEN_ROUTES } from '../route-table.ts';
import { ADMIN_SCREENS, audienceOf, resolveCards } from '../screens.ts';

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
