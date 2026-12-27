import type { ReactElement } from 'react';
import { Navigate } from 'react-router';
import { describe, expect, it } from 'vitest';

import { REDIRECTS, SCREEN_ROUTES } from '../route-table.ts';
import { routes } from '../routes.tsx';

const top = routes[0]?.children ?? [];
const guarded = top.find((r) => r.middleware)?.children ?? [];
const staff = [...top, ...guarded];
const built = (path: string) => staff.find((r) => r.path === path);

describe('staff routes built from the table', () => {
  it.each(SCREEN_ROUTES.map((row) => [row.path, row] as const))(
    '%s has the row handle, an error element and a lazy page',
    async (_path, row) => {
      const route = built(row.path);
      expect(route?.handle).toBe(row.handle);
      expect(route?.errorElement).toBeTruthy();
      const lazy = route?.lazy as () => Promise<{ Component?: unknown; loader?: unknown }>;
      const page = await lazy();
      expect(typeof page.Component).toBe('function');
      expect(typeof page.loader).toBe('function');
    },
  );

  it('builds a Navigate route for each redirect', () => {
    for (const { from, to } of REDIRECTS) {
      const element = built(from)?.element as ReactElement<{ to: string; replace: boolean }>;
      expect(element.type).toBe(Navigate);
      expect(element.props.to).toBe(to);
      expect(element.props.replace).toBe(true);
    }
  });

  it('sends route-check to /engagement', () => {
    const element = built('route-check')?.element as ReactElement<{ to: string }>;
    expect(element.props.to).toBe('/engagement');
  });

  it('passes on the rule of a screen for asking the server again, only when it has one', async () => {
    const load = (path: string) => (built(path)?.lazy as () => Promise<object>)();
    expect(await load('guide/process/:id')).toHaveProperty('shouldRevalidate');
    expect(await load('guide/:menu?')).not.toHaveProperty('shouldRevalidate');
  });
});
