// The header tabs preload code on hover and focus, and never call the data client.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';

import { SiteHeader } from '../site-header.tsx';
import { resetPreloaded } from '../nav/preload.ts';
import { SCREEN_ROUTES } from '../route-table.ts';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('../../data/supabase-client.ts', () => ({
  supabase: { rpc, from: rpc },
  getSupabase: () => ({ rpc, from: rpc }),
}));
vi.mock('../account-menu.tsx', () => ({ AccountMenu: () => null }));
vi.mock('../nav/quick-search.tsx', () => ({ QuickSearch: () => null }));
vi.mock('../nav/admin-menu.tsx', () => ({ AdminMenu: () => null }));
vi.mock('../../data/react-catalog.ts', () => ({
  useCatalogSnapshot: () => ({
    access: {
      state: 'active',
      member: true,
      admin: false,
      editor: false,
      manager: false,
      grants: [],
    },
  }),
}));

beforeEach(resetPreloaded);
afterEach(cleanup);

describe('SiteHeader tab preload', () => {
  it('loads the catalog screen once and makes no rpc call', () => {
    const catalog = SCREEN_ROUTES.find((r) => r.id === 'catalog');
    if (!catalog) throw new Error('no catalog route');
    const load = vi.spyOn(catalog, 'load').mockResolvedValue({});
    const router = createMemoryRouter([{ path: '/', element: <SiteHeader /> }]);
    render(<RouterProvider router={router} />);
    const tab = screen.getByRole('link', { name: 'איתור ספקים' });
    fireEvent.pointerEnter(tab, { pointerType: 'mouse' });
    fireEvent.focus(tab);
    fireEvent.pointerEnter(tab, { pointerType: 'mouse' });
    expect(load).toHaveBeenCalledTimes(1);
    expect(rpc).not.toHaveBeenCalled();
  });
});
