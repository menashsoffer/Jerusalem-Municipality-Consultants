import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Access, Role } from '../../data/access.ts';
import * as catalog from '../../data/react-catalog.ts';
import * as rpc from '../../data/rpc.ts';
import type { CatalogState } from '../../data/snapshot.ts';
import { routes } from '../routes.tsx';
import { SCREEN_ROUTES } from '../route-table.ts';

const user = (role: Role | null, admin = false): Access => ({
  state: 'active',
  member: true,
  admin,
  // The flags the screens' own loaders read; the middleware only looks at admin and grants.
  editor: admin || role === 'editor' || role === 'unit_manager',
  manager: admin || role === 'unit_manager',
  grants: role ? [{ role, unitId: null }] : [],
});

async function isForbidden(path: string, access: Access) {
  vi.spyOn(catalog, 'useCatalogSnapshot').mockReturnValue({ access } as unknown as CatalogState);
  vi.spyOn(rpc, 'identity').mockResolvedValue({ userId: 'u', access });
  vi.spyOn(rpc, 'getAdminSession').mockReturnValue(null);
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  await waitFor(
    () => {
      expect(router.state.initialized && router.state.navigation.state === 'idle').toBe(true);
    },
    { timeout: 5000 },
  );
  const found = screen.queryByRole('heading', { name: 'אין לך הרשאה למסך הזה' }) !== null;
  cleanup();
  vi.restoreAllMocks();
  return found;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('every route row with roles', () => {
  const guarded = SCREEN_ROUTES.filter((r) => r.handle.roles);
  it.each(guarded.map((r) => [r.id, r] as const))('%s: 403 without, in with', async (_id, row) => {
    const path = `/${row.path.replace('/:version?', '')}`;
    expect(await isForbidden(path, user('viewer'))).toBe(true);
    for (const role of row.handle.roles ?? []) {
      expect(await isForbidden(path, user(role))).toBe(false);
    }
    expect(await isForbidden(path, user(null, true))).toBe(false);
  });
});
