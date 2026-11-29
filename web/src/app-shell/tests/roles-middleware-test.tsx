import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Access } from '../../data/access.ts';
import { DataError } from '../../data/client.ts';
import * as rpc from '../../data/rpc.ts';
import { appPath, requireRouteRoles } from '../roles-middleware.ts';
import { ScreenError } from '../screen-error.tsx';
import { routes } from '../routes.tsx';

const access = (over: Partial<Access>): Access => ({
  state: 'active',
  member: true,
  admin: false,
  editor: false,
  manager: false,
  grants: [],
  ...over,
});
const asUser = (a: Access) =>
  vi.spyOn(rpc, 'identity').mockResolvedValue({ userId: 'u', access: a });

function mount(path: string, loader = vi.fn(() => null)) {
  const table: RouteObject[] = [
    {
      middleware: [requireRouteRoles],
      errorElement: <ScreenError />,
      children: [
        { path: 'users', loader, element: <p>users screen</p> },
        { path: 'catalog', loader, element: <p>catalog screen</p> },
      ],
    },
    { path: 'auth', element: <p>sign in</p> },
  ];
  const router = createMemoryRouter(table, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return { router, loader };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('requireRouteRoles', () => {
  it('shows the 403 screen and skips the loader without the role', async () => {
    asUser(access({ grants: [{ role: 'viewer', unitId: null }] }));
    const { loader } = mount('/users');
    expect(await screen.findByRole('heading', { name: 'אין לך הרשאה למסך הזה' })).toBeDefined();
    expect(loader).not.toHaveBeenCalled();
  });

  it('lets a role holder and an admin in', async () => {
    asUser(access({ grants: [{ role: 'unit_manager', unitId: null }] }));
    mount('/users');
    expect(await screen.findByText('users screen')).toBeDefined();
    cleanup();
    asUser(access({ admin: true }));
    mount('/users');
    expect(await screen.findByText('users screen')).toBeDefined();
  });

  it('passes a route without roles and does not call identity', async () => {
    const spy = asUser(access({}));
    mount('/catalog');
    expect(await screen.findByText('catalog screen')).toBeDefined();
    expect(spy).not.toHaveBeenCalled();
  });

  it('is one middleware on a single parent of the staff screens', () => {
    const parents = routes[0]?.children?.filter((r) => r.middleware) ?? [];
    expect(parents).toHaveLength(1);
    expect(parents[0]?.middleware).toContain(requireRouteRoles);
  });

  it('sends a signed-out user to sign-in with next', async () => {
    vi.spyOn(rpc, 'identity').mockRejectedValue(new DataError(401));
    vi.spyOn(rpc, 'getAdminSession').mockReturnValue(null);
    const { router } = mount('/users');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/auth');
    });
    expect(router.state.location.search).toBe('?next=%2Fusers');
  });

  it('reads the in-app path from a hash URL', () => {
    expect(appPath(new URL('http://x/site/#/users?a=1'))).toBe('/users');
    expect(appPath(new URL('http://x/users'))).toBe('/users');
  });
});
