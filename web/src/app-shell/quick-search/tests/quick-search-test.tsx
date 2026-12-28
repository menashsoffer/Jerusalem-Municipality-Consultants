import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';

import type { Access } from '../../../data/access.ts';
import * as rpc from '../../../data/rpc.ts';
import * as site from '../../../data/site.ts';
import { state } from '../../../features/catalog/tests/fixture.ts';
import { routes } from '../../routes.tsx';
import { openQuickSearch } from '../open.tsx';
import { quickResults, type Screen } from '../results.ts';
import { isShortcut, listenForQuickSearch } from '../shortcut.ts';

const screens = (routes[0]?.children ?? []) as readonly Screen[];
const person = (change: Partial<Access>): Access => ({
  state: 'active',
  member: true,
  admin: false,
  editor: false,
  manager: false,
  grants: [],
  ...change,
});
const { suppliers } = state();
const titles = (typed: string, access: Access) =>
  quickResults(typed, { access, suppliers, screens }).map((r) => r.title);

describe('what the quick search finds', () => {
  it('starts with the screens this person may open, each once and without an id', () => {
    const admin = quickResults('', { access: person({ admin: true }), suppliers: [], screens });
    expect(admin.map((r) => r.to)).toEqual(expect.arrayContaining(['/', '/users', '/registries']));
    expect(admin.some((r) => /[:*]|auth/.test(r.to))).toBe(false);
    expect(new Set(admin.map((r) => r.title)).size).toBe(admin.length);
    const plain = titles('', person({}));
    expect(plain).toContain('איתור ספקים');
    expect(plain).not.toContain('משתמשים ותפקידים');
  });

  it('finds a supplier by name, then offers the full search', () => {
    const found = quickResults('ספק אחר', { access: person({}), suppliers, screens });
    expect(found.map((r) => r.to)).toEqual([
      '/supplier/other',
      `/catalog?q=${encodeURIComponent('ספק אחר')}`,
    ]);
  });

  it('finds a supplier by its number, and names that start with the query come first', () => {
    const [first] = suppliers;
    if (!first) throw new Error('no supplier');
    const make = (id: string, name: string, identifiers: string[] = []) => ({
      ...first,
      id,
      name,
      searchNames: [name],
      identifiers,
    });
    const two = [make('b', 'מכון גל', ['512345678']), make('a', 'גל יועצים')];
    const site = { access: person({}), suppliers: two, screens };
    expect(quickResults('ח.פ. 51234', site)[0]?.to).toBe('/supplier/b');
    expect(quickResults('גל', site).map((r) => r.to)).toEqual(
      expect.arrayContaining(['/supplier/a', '/supplier/b']),
    );
    expect(quickResults('גל', site)[0]?.to).toBe('/supplier/a');
  });
});

describe('the quick search dialog', () => {
  const navigate = vi.fn();
  const router = { navigate, routes: routes as readonly Screen[] };
  beforeEach(() => {
    navigate.mockClear();
    Element.prototype.scrollIntoView = vi.fn();
    // jsdom has the element but not its methods.
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
      this.open = false;
    };
    vi.spyOn(site, 'getCatalogState').mockReturnValue(state());
  });
  afterEach(() => {
    act(() => {
      document.querySelector<HTMLDialogElement>('#quick-search')?.close();
    });
    cleanup();
  });
  const open = () => {
    act(() => {
      openQuickSearch(router);
    });
    return screen.getByRole('combobox', { name: 'שם ספק, ח.פ. או מסך' });
  };

  it('opens with the keyboard in the field, moves with the arrows and goes with Enter', async () => {
    const field = open();
    expect(document.activeElement).toBe(field);
    await userEvent.type(field, 'ספק אחר');
    await waitFor(() => {
      expect(screen.getAllByRole('option')).toHaveLength(2);
    });
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowUp}{ArrowUp}');
    const [first] = screen.getAllByRole('option');
    expect(first?.getAttribute('aria-selected')).toBe('true');
    expect(field.getAttribute('aria-activedescendant')).toBe(first?.id);
    await userEvent.keyboard('{Enter}');
    expect(navigate).toHaveBeenCalledWith('/supplier/other');
    expect(document.querySelector('dialog[open]')).toBeNull();
  });

  it('goes with a click, and starts empty the next time', async () => {
    await userEvent.type(open(), 'מתחילים');
    await userEvent.click(await screen.findByRole('option', { name: 'איך מתחילים' }));
    expect(navigate).toHaveBeenCalledWith('/start');
    expect(open()).toHaveProperty('value', '');
  });

  it('says when the suppliers could not load', async () => {
    vi.spyOn(site, 'getCatalogState').mockReturnValue(null);
    vi.spyOn(rpc, 'freshToken').mockRejectedValue(new Error('offline'));
    open();
    expect(await screen.findByText('רשימת הספקים לא נטענה.')).toBeDefined();
  });

  it('answers Ctrl+K for signed-in staff only, and not over another dialog', async () => {
    const access = vi.spyOn(site, 'getAccess').mockReturnValue(null);
    listenForQuickSearch(window, router);
    const press = () => {
      const event = new KeyboardEvent('keydown', { code: 'KeyK', ctrlKey: true, cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(press()).toBe(false);
    access.mockReturnValue(person({}));
    expect(press()).toBe(true);
    await waitFor(() => {
      expect(document.querySelectorAll('dialog[open]')).toHaveLength(1);
    });
    expect(press()).toBe(true);
    expect(document.querySelectorAll('dialog[open]')).toHaveLength(1);
  });
});

it('knows the shortcut by the place of the key, in Hebrew too', () => {
  const key = (change: KeyboardEventInit) => new KeyboardEvent('keydown', change);
  expect(isShortcut(key({ code: 'KeyK', key: 'ל', ctrlKey: true }))).toBe(true);
  expect(isShortcut(key({ code: 'KeyK', key: 'k', metaKey: true }))).toBe(true);
  expect(isShortcut(key({ code: 'KeyK', key: 'K', ctrlKey: true, shiftKey: true }))).toBe(false);
  expect(isShortcut(key({ code: 'KeyK', key: 'k' }))).toBe(false);
});
