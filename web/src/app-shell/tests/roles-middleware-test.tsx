import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Access } from '../../data/access.ts';
import { accessWith } from './fixtures/access.ts';
import { DataError } from '../../data/client.ts';
import * as rpc from '../../data/rpc.ts';
import { requireRouteRoles } from '../roles-middleware.ts';
import { routes } from '../routes.tsx';
import { ScreenError } from '../screen-error.tsx';
import { SCREEN_ROUTES } from '../route-table.ts';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const at = (path: string) => ({ request: new Request(`http://x${path}`) }) as never;
const run = (path: string) => requireRouteRoles(at(path), (() => undefined) as never);
const asUser = (access: Access) =>
  vi.spyOn(rpc, 'identity').mockResolvedValue({ userId: 'u', access });

describe('requireRouteRoles', () => {
  it('throws 403 for a user without the role', async () => {
    asUser(accessWith(['viewer']));
    await expect(run('/users')).rejects.toMatchObject({ status: 403 });
  });

  it('lets a role holder and an admin in', async () => {
    asUser(accessWith(['unit_manager']));
    await expect(run('/users')).resolves.toBeUndefined();
    asUser(accessWith([], true));
    await expect(run('/errors')).resolves.toBeUndefined();
  });

  it('passes a route without roles and does not call identity', async () => {
    const spy = asUser(accessWith([]));
    await run('/catalog');
    expect(spy).not.toHaveBeenCalled();
  });

  it('passes the 401 of a signed-out user on', async () => {
    vi.spyOn(rpc, 'identity').mockRejectedValue(new DataError(401));
    await expect(run('/users')).rejects.toMatchObject({ status: 401 });
  });
});

describe('guarded staff routes', () => {
  it('shows the 403 screen and never calls the loader', async () => {
    asUser(accessWith(['viewer']));
    const loader = vi.fn(() => null);
    const guarded = routes[0]?.children?.find((r) => r.middleware);
    expect(guarded?.middleware).toEqual([requireRouteRoles]);
    const router = createMemoryRouter(
      [
        {
          path: '/',
          children: [
            {
              middleware: [requireRouteRoles],
              errorElement: <ScreenError />,
              children: [
                {
                  path: 'users',
                  loader,
                  Component: () => <p>users</p>,
                  handle: SCREEN_ROUTES[0]?.handle,
                },
              ],
            },
          ],
        },
      ],
      { initialEntries: ['/users'] },
    );
    render(<RouterProvider router={router} />);
    expect(await screen.findByRole('heading', { name: 'אין לך הרשאה למסך הזה' })).toBeDefined();
    expect(loader).not.toHaveBeenCalled();
  });

  it('sends a signed-out user to sign-in with next', async () => {
    vi.spyOn(rpc, 'identity').mockRejectedValue(new DataError(401));
    vi.spyOn(rpc, 'getAdminSession').mockReturnValue(null);
    const router = createMemoryRouter(
      [
        {
          path: '/',
          children: [
            { path: 'auth', Component: () => <p>sign in</p> },
            {
              middleware: [requireRouteRoles],
              errorElement: <ScreenError />,
              children: [{ path: 'users', Component: () => <p>users</p> }],
            },
          ],
        },
      ],
      { initialEntries: ['/users'] },
    );
    render(<RouterProvider router={router} />);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/auth');
    });
    expect(router.state.location.search).toBe('?next=%2Fusers');
  });
});
