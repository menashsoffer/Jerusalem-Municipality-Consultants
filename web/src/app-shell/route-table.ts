import type { Role } from '../data/access.ts';
import type { Section } from './sections.ts';

export type SectionKey = Section['key'];

/** What a screen's route carries: the tab title, its section and who may open it. */
export interface RouteHandle {
  title: string;
  section: SectionKey | null;
  roles?: readonly Role[];
  navLabel?: string;
}

export interface ScreenRoute {
  id: string;
  path: string;
  handle: RouteHandle;
  load: () => Promise<Record<string, unknown>>;
}

/** One row per staff screen (router spec 4.1). routes.tsx builds the staff routes from it. */
export const SCREEN_ROUTES: readonly ScreenRoute[] = [
  {
    id: 'catalog',
    path: 'catalog',
    handle: { title: 'איתור ספקים', section: 'catalog' },
    load: () => import('../features/catalog/catalog-page.tsx'),
  },
  {
    id: 'supplier-new',
    path: 'supplier/new',
    handle: { title: 'הוספת ספק', section: 'catalog', roles: ['editor', 'unit_manager'] },
    load: () => import('../features/supplier/add-page.tsx'),
  },
  {
    id: 'supplier-detail',
    path: 'supplier/:id',
    handle: { title: 'פרטי ספק', section: 'catalog' },
    load: () => import('../features/supplier/supplier-page.tsx'),
  },
  {
    id: 'categories',
    path: 'categories',
    handle: { title: 'בקשות קטגוריה', section: 'admin', roles: [] },
    load: () => import('../features/categories/categories-page.tsx'),
  },
  {
    id: 'identifiers',
    path: 'identifiers',
    handle: { title: 'מועמדי מזהה ספק', section: 'admin', roles: [] },
    load: () => import('../features/identifiers/identifiers-page.tsx'),
  },
  {
    id: 'admin',
    path: 'admin',
    handle: { title: 'ניהול', section: 'admin' },
    load: () => import('./home-page.tsx'),
  },
  {
    id: 'engagement',
    path: 'engagement',
    handle: { title: 'בקשות התקשרות', section: 'requests' },
    load: () => import('../features/route-check/engagement-page.tsx'),
  },
  {
    id: 'addresses',
    path: 'addresses',
    handle: { title: 'כתובות לבדיקה', section: 'admin', roles: [] },
    load: () => import('../features/addresses/addresses-page.tsx'),
  },
  {
    id: 'start',
    path: 'start',
    handle: { title: 'איך מתחילים', section: null },
    load: () => import('../features/start/start-page.tsx'),
  },
  {
    id: 'registries',
    path: 'registries/:version?',
    handle: { title: 'אימות מאגרים', section: 'admin', roles: ['unit_manager'] },
    load: () => import('../features/registries/registries-route.tsx'),
  },
  {
    id: 'load-control',
    path: 'load-control',
    handle: { title: 'בקרת טעינה', section: 'admin', roles: ['auditor'] },
    load: () => import('../features/load-control/load-control-page.tsx'),
  },
  {
    id: 'users',
    path: 'users',
    handle: { title: 'משתמשים ותפקידים', section: 'admin', roles: ['unit_manager'] },
    load: () => import('../features/users/users-page.tsx'),
  },
  {
    id: 'supplier-links',
    path: 'supplier-links',
    handle: { title: 'שיוכים לאזור האישי', section: 'admin', roles: [] },
    load: () => import('../features/supplier-links/links-page.tsx'),
  },
  {
    id: 'thresholds',
    path: 'thresholds',
    handle: { title: 'אישור הסף החודשי', section: 'admin', roles: [] },
    load: () => import('../features/thresholds/thresholds-page.tsx'),
  },
  {
    id: 'import',
    path: 'import',
    handle: { title: 'קליטת ספקים מאקסל', section: 'admin', roles: [] },
    load: () => import('../features/excel-import/import-page.tsx'),
  },
  {
    id: 'usage',
    path: 'usage',
    handle: { title: 'שימוש באתר', section: 'admin', roles: [] },
    load: () => import('../features/usage/usage-page.tsx'),
  },
  {
    id: 'errors',
    path: 'errors',
    handle: { title: 'שגיאות באתר', section: 'admin', roles: [] },
    load: () => import('../features/errors/errors-page.tsx'),
  },
  {
    id: 'guide',
    path: 'guide/:menu?',
    handle: { title: 'תהליכי התקשרות ותשלום', section: 'requests' },
    load: () => import('../features/guide/guide-page.tsx'),
  },
  {
    id: 'guide-process',
    path: 'guide/process/:id',
    handle: { title: 'תהליך התקשרות ותשלום', section: 'requests' },
    load: () => import('../features/guide/process-page.tsx'),
  },
  {
    id: 'auth',
    path: 'auth',
    handle: { title: 'כניסה והרשאות', section: null },
    load: () => import('../features/auth/auth-page.tsx'),
  },
];

/** Old paths that now lead to another screen. */
export const REDIRECTS: readonly { from: string; to: string }[] = [
  { from: 'route-check', to: '/engagement' },
];
