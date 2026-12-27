import type { ComponentType } from 'react';
import { Navigate } from 'react-router';
import type { LoaderFunction, RouteObject, ShouldRevalidateFunction } from 'react-router';

import { Layout } from './layout.tsx';
import { ScreenError } from './screen-error.tsx';
import { PageLoader } from '../ui/logo-dots.tsx';
import { RouteError } from './route-error.tsx';
import { requireRouteRoles } from './roles-middleware.ts';
import { REDIRECTS, SCREEN_ROUTES, type RouteHandle, type ScreenRoute } from './route-table.ts';
import { getAdminSession, identity } from '../data/rpc.ts';

export type { RouteHandle };

function prefetchAccess(): null {
  // A warm-up only: the screen's own loader asks again and shows any failure.
  if (getAdminSession()) void identity().catch(() => undefined);
  return null;
}

/** A page exports Component, or a single component named *Page. */
function pickComponent(m: Record<string, unknown>): ComponentType {
  if (m.Component) return m.Component as ComponentType;
  const names = Object.keys(m).filter((k) => k.endsWith('Page'));
  const [name] = names;
  if (names.length !== 1 || !name) throw new Error(`Ambiguous page component: ${names.join()}`);
  return m[name] as ComponentType;
}

export function screenRoute(row: ScreenRoute): RouteObject {
  return {
    path: row.path,
    handle: row.handle,
    errorElement: <ScreenError />,
    lazy: async () => {
      const m = await row.load();
      return {
        Component: pickComponent(m),
        loader: m.loader as LoaderFunction,
        // A screen may keep its data while only its address's search changes (the guide's walk).
        ...(m.shouldRevalidate
          ? { shouldRevalidate: m.shouldRevalidate as ShouldRevalidateFunction }
          : {}),
      };
    },
  };
}

// Checking a saved request moved into the requests screen (screens-spec-he.md 2).
export function redirectRoute(r: { from: string; to: string }): RouteObject {
  const target = SCREEN_ROUTES.find((s) => `/${s.path}` === r.to);
  return { path: r.from, handle: target?.handle, element: <Navigate to={r.to} replace /> };
}

/**
 * The route table. Staff screens are built from SCREEN_ROUTES and each loads lazily, so a
 * visitor downloads only the screen they open. A feature adds one row there for its route.
 */
export const routes: RouteObject[] = [
  {
    path: '/',
    element: <Layout />,
    errorElement: <RouteError />,
    // Starts loading who the user is on any first screen, so the top bar shows the right tabs.
    loader: prefetchAccess,
    shouldRevalidate: () => false,
    // Shown while the first lazily loaded screen arrives.
    hydrateFallbackElement: <PageLoader />,
    children: [
      // Staff start at the home screen; anyone else is sent on to the catalog's explanation.
      {
        index: true,
        handle: { title: 'בית' },
        errorElement: <ScreenError />,
        lazy: async () => {
          const m = await import('./home/home-page.tsx');
          return { Component: m.HomePage, loader: m.loader };
        },
      },
      // One roles check before any staff screen loads (router spec 4.2).
      {
        middleware: [requireRouteRoles],
        errorElement: <ScreenError />,
        children: SCREEN_ROUTES.map(screenRoute),
      },
      ...REDIRECTS.map(redirectRoute),
      {
        path: '*',
        handle: { title: 'הדף לא נמצא', section: null } satisfies RouteHandle,
        lazy: async () => ({ Component: (await import('./not-found-page.tsx')).NotFoundPage }),
      },
    ],
  },
  // The supplier personal area has its own frame, without the staff tabs (supplier-portal spec 6).
  {
    path: '/supplier-area',
    errorElement: <RouteError />,
    hydrateFallbackElement: <PageLoader />,
    lazy: async () => ({
      Component: (await import('./supplier-area-layout.tsx')).SupplierAreaLayout,
    }),
    children: [
      {
        index: true,
        handle: { title: 'האזור האישי לספקים' },
        errorElement: <ScreenError />,
        lazy: async () => {
          const m = await import('../features/supplier-area/supplier-area-page.tsx');
          return { Component: m.SupplierAreaPage, loader: m.loader };
        },
      },
      {
        path: 'login',
        handle: { title: 'כניסה לספקים' },
        lazy: async () => ({
          Component: (await import('./supplier-area-login.tsx')).SupplierAreaLogin,
        }),
      },
      {
        path: '*',
        handle: { title: 'לא נמצא באזור הספקים' },
        lazy: async () => ({
          Component: (await import('./supplier-area-not-found.tsx')).SupplierAreaNotFound,
        }),
      },
    ],
  },
];
