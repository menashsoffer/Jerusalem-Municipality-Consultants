// Tab preload (router spec 4.6): code only, once, never on touch.
import assert from 'node:assert/strict';
import { beforeEach, it, mock } from 'node:test';
import type { FocusEvent, PointerEvent } from 'react';

import { preloadHandlers, resetPreloaded } from '../nav/preload.ts';
import type { ScreenRoute } from '../route-table.ts';

const mouse = { pointerType: 'mouse' } as PointerEvent;
const touch = { pointerType: 'touch' } as PointerEvent;
const focus = {} as FocusEvent;

function rows(load: () => Promise<Record<string, unknown>>): ScreenRoute[] {
  return [{ id: 'catalog', path: 'catalog', handle: { title: 't', section: 'catalog' }, load }];
}

const ok = () => mock.fn(() => Promise.resolve({}));

beforeEach(resetPreloaded);

it('loads once on hover and not again on hover or focus', () => {
  const load = ok();
  const h = preloadHandlers('/catalog', rows(load));
  h.onPointerEnter(mouse);
  h.onPointerEnter(mouse);
  h.onFocus(focus);
  assert.equal(load.mock.callCount(), 1);
});

it('loads on focus', () => {
  const load = ok();
  preloadHandlers('/catalog', rows(load)).onFocus(focus);
  assert.equal(load.mock.callCount(), 1);
});

it('skips touch pointers', () => {
  const load = ok();
  preloadHandlers('/catalog', rows(load)).onPointerEnter(touch);
  assert.equal(load.mock.callCount(), 0);
});

it('does nothing for a path with no route row', () => {
  const load = ok();
  const h = preloadHandlers('/', rows(load));
  h.onPointerEnter(mouse);
  assert.equal(load.mock.callCount(), 0);
});

it('swallows a rejection and retries later', async () => {
  const load = mock.fn(() => Promise.reject(new Error('offline')));
  const h = preloadHandlers('/catalog', rows(load));
  h.onPointerEnter(mouse);
  await new Promise((resolve) => setImmediate(resolve));
  h.onPointerEnter(mouse);
  assert.equal(load.mock.callCount(), 2);
});
