import { afterEach, describe, expect, it, vi } from 'vitest';

import * as rpc from '../../data/rpc.ts';
import { requireRouteRoles } from '../roles-middleware.ts';
import { SCREEN_ROUTES } from '../route-table.ts';
import { accessWith } from './fixtures/access.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

const guarded = SCREEN_ROUTES.filter((row) => row.handle.roles);
const run = (row: (typeof SCREEN_ROUTES)[number]) => {
  const path = `/${row.path.replace(':id', 'x').replace('/:version?', '')}`;
  return requireRouteRoles(
    { request: new Request(`http://x${path}`) } as never,
    (() => undefined) as never,
  );
};
const asUser = (roles: Parameters<typeof accessWith>[0]) =>
  vi.spyOn(rpc, 'identity').mockResolvedValue({ userId: 'u', access: accessWith(roles) });

describe('every row with roles', () => {
  it.each(guarded.map((row) => [row.id, row] as const))(
    '%s guards its screen',
    async (_id, row) => {
      asUser(['viewer']);
      await expect(run(row)).rejects.toMatchObject({ status: 403 });
      for (const role of row.handle.roles ?? []) {
        asUser([role]);
        await expect(run(row)).resolves.toBeUndefined();
      }
      vi.spyOn(rpc, 'identity').mockResolvedValue({ userId: 'u', access: accessWith([], true) });
      await expect(run(row)).resolves.toBeUndefined();
    },
  );
});
