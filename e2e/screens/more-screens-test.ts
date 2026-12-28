// The rest of the site's screens, as screens-test.ts checks the main ones: every screen opens on
// the built page, where the Content-Security-Policy applies (the guide crashed on it, 27.12.2026).
// `npm run screen-map` fails on a screen with no approved tree, so a new one must be added here.
import { expect, test } from '@playwright/test';
import { signIn, type ACCOUNTS } from '../support/accounts.ts';
import { checkScreen } from '../support/screen-checks.ts';

interface Screen {
  name: string;
  path: string;
  heading: string;
  /** Who opens it; a system admin unless said otherwise, null for a visitor. */
  as?: keyof typeof ACCOUNTS | null;
  /** The day the browser believes it is, for a screen that shows the last days. */
  today?: string;
}

const SCREENS: Screen[] = [
  {
    name: 'supplier-detail',
    path: '/supplier/d6000000-0000-0000-0000-000000000003',
    heading: 'יועץ דמה',
  },
  { name: 'catalog-all', path: '/catalog?all=1', heading: 'איתור ספקים' },
  { name: 'categories', path: '/categories', heading: 'בקשות קטגוריה' },
  { name: 'addresses', path: '/addresses', heading: 'כתובות לבדיקה' },
  { name: 'start', path: '/start', heading: 'איך מתחילים' },
  { name: 'registries', path: '/registries', heading: 'אימות מאגרים' },
  { name: 'load-control', path: '/load-control', heading: 'בקרת טעינה' },
  { name: 'users', path: '/users', heading: 'משתמשים ותפקידים' },
  { name: 'supplier-links', path: '/supplier-links', heading: 'שיוכים' },
  { name: 'thresholds', path: '/thresholds', heading: 'הסף' },
  { name: 'import', path: '/import', heading: 'קליטת ספקים' },
  // e2e/seed.sql has visits in the week before this day; the tests' own visits come later.
  { name: 'usage', path: '/usage', heading: 'שימוש באתר', today: '2026-10-15' },
  { name: 'errors', path: '/errors', heading: 'שגיאות באתר' },
  { name: 'guide', path: '/guide', heading: 'מה תרצה לבצע?' },
  { name: 'guide-process', path: '/guide/process/1', heading: 'רפרנט רכש באגף' },
  { name: 'auth', path: '/auth', heading: 'כניסה והרשאות', as: null },
  { name: 'supplier-area', path: '/supplier-area', heading: 'עמותת דמה לייעוץ', as: 'supplier' },
];

for (const { name, path, heading, as = 'admin', today } of SCREENS) {
  test(`${name} opens with no error, fits, is accessible and looks as approved`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    if (today) await page.clock.setFixedTime(`${today}T07:00:00Z`);
    if (as) await signIn(page, as);
    await page.goto(`/#${path}`);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    await checkScreen(page, name);
    expect(errors, 'the page threw an error').toEqual([]);
  });
}
