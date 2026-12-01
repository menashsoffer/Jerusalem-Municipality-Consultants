// The account card and the home greeting use the stored name, not the address (issue #349).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';

import * as catalog from '../../data/react-catalog.ts';
import * as site from '../../data/site.ts';
import { setAdminSession } from '../../data/rpc.ts';
import type { Access } from '../../data/access.ts';
import type { DataClient } from '../../data/client.ts';
import type { CatalogState } from '../../data/snapshot.ts';
import { accountLabel } from '../account-name.ts';
import { AccountMenu } from '../account-menu.tsx';

const ACCESS: Access = {
  state: 'active',
  member: true,
  admin: true,
  editor: false,
  manager: false,
  grants: [{ role: 'admin', unitId: null }],
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  setAdminSession(null);
});

function signIn(userId: string, rows: Record<string, string>[]) {
  vi.spyOn(catalog, 'useCatalogSnapshot').mockReturnValue({
    access: ACCESS,
  } as unknown as CatalogState);
  const list = vi.fn().mockResolvedValue(rows);
  vi.spyOn(site, 'data').mockReturnValue({ list } as unknown as DataClient);
  const claims = { email: 'menashe8916@example.test', sub: userId };
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  setAdminSession({ token: `x.${payload}.x`, exp: Date.now() + 3_600_000, refresh: 'r' });
  return list;
}

function show() {
  const router = createMemoryRouter([{ path: '/', element: <AccountMenu /> }]);
  render(<RouterProvider router={router} />);
}

describe('accountLabel', () => {
  it('prefers the stored name and its first letter', () => {
    expect(accountLabel({ first: 'מנשה', last: 'סופר' }, 'm@example.test')).toEqual({
      full: 'מנשה סופר',
      initial: 'מ',
    });
  });

  it('falls back to the address only when no name is stored', () => {
    expect(accountLabel(null, 'dana@example.test')).toEqual({ full: 'dana', initial: 'D' });
    expect(accountLabel({ first: '', last: '' }, null)).toEqual({
      full: 'האזור האישי',
      initial: null,
    });
  });
});

describe('the account card', () => {
  it('shows the name from the profile on the card', async () => {
    const list = signIn('11111111-1111-4111-8111-111111111111', [
      { first_name: 'מנשה', last_name: 'סופר' },
    ]);
    show();
    const card = await screen.findByRole('link', { name: 'מנשה סופר, האזור האישי' });
    expect(card.getAttribute('href')).toBe('/auth');
    expect(card.textContent).toContain('מ');
    expect(card.textContent).not.toContain('menashe8916');
    expect(list).toHaveBeenCalledWith('profiles', {
      user_id: 'eq.11111111-1111-4111-8111-111111111111',
    });
  });

  it('keeps the address when the profile has no name', async () => {
    signIn('22222222-2222-4222-8222-222222222222', []);
    show();
    expect(await screen.findByRole('link', { name: /menashe8916/ })).toBeDefined();
  });
});
