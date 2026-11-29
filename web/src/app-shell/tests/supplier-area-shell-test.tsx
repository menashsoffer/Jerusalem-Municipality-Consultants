import { cleanup, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import * as rpc from '../../data/rpc.ts';
import { SupplierAreaLayout } from '../supplier-area-layout.tsx';
import { SupplierAreaLogin } from '../supplier-area-login.tsx';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderArea() {
  const router = createMemoryRouter(
    [
      {
        path: '/supplier-area',
        Component: SupplierAreaLayout,
        children: [{ path: 'login', Component: SupplierAreaLogin }],
      },
    ],
    { initialEntries: ['/supplier-area/login'] },
  );
  render(<RouterProvider router={router} />);
}

describe('the supplier area frame', () => {
  it('shows the area brand and the supplier sign-in, without staff tabs or sign-out', async () => {
    vi.spyOn(rpc, 'getAdminSession').mockReturnValue(null);
    renderArea();
    expect(
      await screen.findByRole('heading', { name: 'האזור האישי לספקי עיריית ירושלים' }),
    ).toBeDefined();
    expect(document.title).toBe('האזור האישי לספקים | עיריית ירושלים');
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.queryByRole('button', { name: /יציאה/, hidden: true })).toBeNull();
  });

  it('opens an account card with sign-out and no staff links to a signed-in person', async () => {
    const claims = Buffer.from(JSON.stringify({ email: 'office@supplier.test' })).toString(
      'base64url',
    );
    const token = `x.${claims}.x`;
    vi.spyOn(rpc, 'getAdminSession').mockReturnValue({ token, exp: 0, refresh: null });
    renderArea();
    const card = await screen.findByRole('button', { name: /office/ });
    expect(card.getAttribute('popovertarget')).toBe('account-menu');
    const menu = document.getElementById('account-menu');
    expect(menu?.textContent).toContain('office@supplier.test');
    expect(screen.getByRole('button', { name: 'יציאה מהמערכת', hidden: true })).toBeDefined();
    expect(screen.queryByRole('navigation', { name: 'החשבון שלי', hidden: true })).toBeNull();
  });
});
