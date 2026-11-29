// The two not-found screens inside their real frames: the staff Layout marks the catalog tab on a
// missing supplier, and the real route table sends a wrong supplier-area link to the area's 404.
import { cleanup, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DataError } from '../../data/client.ts';
import * as catalog from '../../data/react-catalog.ts';
import * as rpc from '../../data/rpc.ts';
import type { Access } from '../../data/access.ts';
import type { CatalogState } from '../../data/snapshot.ts';

import { Layout } from '../layout.tsx';
import { routes } from '../routes.tsx';
import { ScreenError } from '../screen-error.tsx';

const ACCESS: Access = {
  state: 'active',
  member: true,
  admin: true,
  editor: false,
  manager: false,
  grants: [],
};

beforeEach(() => {
  vi.spyOn(catalog, 'useCatalogSnapshot').mockReturnValue({
    access: ACCESS,
  } as unknown as CatalogState);
  vi.spyOn(rpc, 'identity').mockResolvedValue({ userId: 'u', access: ACCESS });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('not-found screens in their frames', () => {
  it('marks the catalog tab on a missing supplier', async () => {
    const table = [
      {
        path: '/',
        element: <Layout />,
        children: [
          {
            path: 'supplier/:id',
            element: <p />,
            loader: () => {
              throw new DataError(404);
            },
            errorElement: <ScreenError />,
          },
        ],
      },
    ];
    const router = createMemoryRouter(table, { initialEntries: ['/supplier/999'] });
    render(<RouterProvider router={router} />);
    await screen.findByRole('heading', { level: 1, name: 'הספק לא נמצא' });
    const nav = screen.getByRole('navigation', { name: 'ניווט ראשי' });
    const current = nav.querySelectorAll('[aria-current="page"]');
    expect(current).toHaveLength(1);
    expect(current[0]?.textContent).toBe('איתור ספקים');
  });

  it('routes a wrong supplier-area link to the area 404 in the real route table', async () => {
    const router = createMemoryRouter(routes, { initialEntries: ['/supplier-area/xyz'] });
    render(<RouterProvider router={router} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'הדף לא נמצא' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'לאזור האישי' })).toBeDefined();
    expect(screen.queryByRole('navigation', { name: 'ניווט ראשי' })).toBeNull();
    expect(screen.queryByText('שגיאה 404')).toBeNull();
  });
});
