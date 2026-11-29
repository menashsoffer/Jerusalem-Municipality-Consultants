// The admin menu on the "ניהול" tab (navigation-spec-he.md 3.2): screens by role, counts, keys.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';

import type { Access, Role } from '../../data/access.ts';
import { AdminMenu } from '../nav/admin-menu.tsx';
import { badgeText, waitingTotal, ADMIN_SCREENS } from '../screens.ts';

const counts = vi.hoisted(() => {
  const value: Record<string, number> = {};
  return { value };
});
vi.mock('../home-page.tsx', () => ({ overview: () => Promise.resolve(counts.value) }));

afterEach(() => {
  cleanup();
  counts.value = {};
});

function access(roles: Role[]): Access {
  return {
    state: 'active',
    member: true,
    admin: roles.includes('admin'),
    editor: roles.includes('editor'),
    manager: roles.includes('unit_manager'),
    grants: roles.map((role) => ({ role, unitId: null })),
  };
}

function show(roles: Role[]) {
  const element = <AdminMenu access={access(roles)} current={false} icon={null} />;
  const router = createMemoryRouter([{ path: '/x', element }], { initialEntries: ['/x'] });
  render(<RouterProvider router={router} />);
  return screen.getByRole('navigation', { name: 'מסכי ניהול', hidden: true });
}

const names = (menu: HTMLElement) => [...menu.querySelectorAll('a')].map((a) => a.textContent);

describe('admin menu', () => {
  it('lists only the screens the role may open, in their groups', () => {
    const menu = show(['editor']);
    expect(names(menu)).toEqual(['הוספת ספק למאגר']);
    expect(within(menu).queryByRole('region', { name: 'מחכה לך', hidden: true })).toBeNull();
  });

  it('shows each count above zero and the total on the tab', async () => {
    counts.value = { users_pending: 2, identifiers_pending: 0, categories_pending: 5 };
    const menu = show(['admin']);
    expect(await screen.findByRole('button', { name: 'ניהול, 7 ממתינים' })).toBeDefined();
    const users = within(menu).getByRole('link', { name: /משתמשים ותפקידים/, hidden: true });
    expect(users.textContent).toBe('משתמשים ותפקידים2');
    const ids = within(menu).getByRole('link', { name: /מועמדי מזהה ספק/, hidden: true });
    expect(ids.textContent).toBe('מועמדי מזהה ספק');
    expect(menu.parentElement?.querySelector('a[href="/admin"]')?.textContent).toBe(
      'כל מסכי הניהול',
    );
  });

  it('moves between rows with the arrow keys and wraps around', () => {
    const menu = show(['admin']);
    // jsdom hides a closed popover and will not focus inside it; the test plays it open.
    menu.parentElement?.removeAttribute('popover');
    const rows = [...(menu.parentElement?.querySelectorAll('a') ?? [])];
    rows[0]?.focus();
    fireEvent.keyDown(rows[0] ?? menu, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(rows.at(-1));
    fireEvent.keyDown(document.activeElement ?? menu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(rows[0]);
  });
});

describe('badge text', () => {
  it('caps at 99+ and adds the screens the user may open', () => {
    expect(badgeText(7)).toBe('7');
    expect(badgeText(100)).toBe('99+');
    const pending = { users_pending: 3, thresholds_pending: 1 };
    expect(waitingTotal(ADMIN_SCREENS, pending)).toBe(4);
  });
});
