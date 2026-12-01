// The main screens on a phone and on a desktop (Menash, 25.11.2026): each one must fit the
// screen, name every button, pass axe, and look like its approved picture in baseline/.
// A deliberate change of look: `npm run e2e:screens:update`, then review the new pictures
// in the pull request. documentation/e2e-tests-he.md explains it in Hebrew.
import { expect, test, type Page } from '@playwright/test';
import { signIn } from '../support/accounts.ts';
import {
  checkScreen,
  expectAccessible,
  expectNoBrokenBadges,
  expectNoSidewaysScroll,
} from '../support/screen-checks.ts';

interface Screen {
  name: string;
  path: string;
  /** What shows once the screen has loaded its data. */
  ready: (page: Page) => Promise<void>;
  /** The screen greets by the hour: pin the clock to 09:00 today so its tree stays the same. */
  morning?: true;
}

/** 09:00 today in Jerusalem (07:00 UTC in winter, 06:00 in summer; both are morning). */
function morningToday(): Date {
  const at = new Date();
  at.setUTCHours(7, 0, 0, 0);
  return at;
}

const heading = (name: RegExp | string) => async (page: Page) => {
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
};

const SCREENS: Screen[] = [
  {
    name: 'home',
    path: '/',
    morning: true,
    ready: async (page) => {
      await heading(/טוב/)(page);
      await expect(page.getByRole('heading', { name: 'מחכה לך' })).toBeVisible();
    },
  },
  {
    name: 'catalog',
    path: '/catalog',
    ready: async (page) => {
      await expect(page.getByRole('heading', { level: 2, name: 'מה אתה מחפש?' })).toBeVisible();
    },
  },
  { name: 'supplier-new', path: '/supplier/new', ready: heading(/הוספת ספק/) },
  {
    name: 'identifiers',
    path: '/identifiers',
    ready: async (page) => {
      await expect(page.getByText('512345678').first()).toBeVisible();
    },
  },
  { name: 'admin', path: '/admin', ready: heading('ניהול') },
  { name: 'engagement', path: '/engagement', ready: heading(/בקשות/) },
  {
    name: 'supplier-area-login',
    path: '/supplier-area/login',
    ready: heading('האזור האישי לספקי עיריית ירושלים'),
  },
];

test.beforeEach(async ({ page }) => {
  await signIn(page, 'admin');
});

for (const screen of SCREENS) {
  test(`${screen.name} fits, names its buttons, is accessible and looks as approved`, async ({
    page,
  }) => {
    if (screen.morning) await page.clock.setFixedTime(morningToday());
    await page.goto(`/#${screen.path}`);
    await screen.ready(page);
    await checkScreen(page, screen.name);
  });
}

test('the account menu opens from the card with its links and sign-out', async ({ page }) => {
  await page.goto('/#/catalog?all=1');
  await expect(page.getByRole('link', { name: /חברת דמה הנדסה/ }).first()).toBeVisible();
  await page.getByRole('button', { name: /admin/ }).click();
  const links = page.getByRole('navigation', { name: 'החשבון שלי' });
  await expect(links.getByRole('link', { name: 'האזור האישי' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'יציאה מהמערכת' })).toBeVisible();
  await checkScreen(page, 'account-menu-open', '#account-menu');
  await page.keyboard.press('Escape');
  await expect(links).toBeHidden();
  await expect(page.getByRole('button', { name: /admin/ })).toBeFocused();
});

test('the admin menu opens from its tab with the screens and closes back to it', async ({
  page,
}) => {
  await page.goto('/#/engagement');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const tab = page.getByRole('button', { name: /^ניהול/ });
  await tab.click();
  const menu = page.getByRole('navigation', { name: 'מסכי ניהול' });
  await expect(menu.getByRole('link', { name: /משתמשים ותפקידים/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'כל מסכי הניהול' })).toBeVisible();
  // On a phone the tap lands where the sheet opens; move away so no row shows a hover.
  await page.mouse.move(0, 0);
  await checkScreen(page, 'admin-menu-open', '#admin-menu');
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(tab).toBeFocused();
});

test('on an admin screen "ניהול" in the back row opens the admin menu', async ({ page }) => {
  await page.goto('/#/thresholds');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const opener = page.getByRole('button', { name: 'ניהול, פתיחת תפריט הניהול' });
  await opener.click();
  const menu = page.getByRole('navigation', { name: 'מסכי ניהול' });
  await menu.getByRole('link', { name: /משתמשים ותפקידים/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'משתמשים ותפקידים' })).toBeVisible();
  await expect(menu).toBeHidden();
});

test('the quick search opens the catalog with the query', async ({ page, isMobile }) => {
  await page.goto('/#/engagement');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  if (isMobile) {
    await page.getByRole('button', { name: 'חיפוש מהיר' }).click();
    await expect(page.locator('#quick-search-panel')).toBeVisible();
    await checkScreen(page, 'quick-search-open', '#quick-search-panel');
  }
  const box = page.getByRole('searchbox', { name: 'חיפוש מהיר של ספק' }).filter({ visible: true });
  await box.fill('חברת דמה');
  await box.press('Enter');
  await expect(page).toHaveURL(/#\/catalog\?q=/);
  await expect(page.getByRole('link', { name: /חברת דמה הנדסה/ }).first()).toBeVisible();
});

test('an identifier candidate opens with its two decision buttons, neither saving', async ({
  page,
}) => {
  await page.goto('/#/identifiers');
  await page.getByText('512345678').first().click();
  const decision = page.getByRole('form', { name: /החלטה על מועמד/ }).first();
  await expect(decision.getByRole('button', { name: 'קבלה לבדיקה נוספת' })).toBeVisible();
  await expect(decision.getByRole('button', { name: 'דחיית המועמד' })).toBeVisible();
  await checkScreen(page, 'identifiers-open');
});

test('the supplier edit dialog keeps save off until a change, and status apart', async ({
  page,
}) => {
  await page.goto('/#/supplier/d6000000-0000-0000-0000-000000000003');
  await page.getByRole('button', { name: 'עריכה' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'שמירה' })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'סימון כלא פעיל' })).toBeVisible();
  await checkScreen(page, 'supplier-edit', '#supplier-edit-dialog');
});

// Menash's phone, 1.12.2026: the badge broke in two and read as two badges. The thresholds
// change every month, so this screen is checked without an approved picture.
test('the thresholds in force show their badge whole', async ({ page }) => {
  await page.goto('/#/thresholds');
  const current = page.getByRole('region', { name: 'הספים בתוקף היום' });
  const badge = current.getByText('חישוב פנימי, לא פורסם רשמית');
  await expect(badge).toBeVisible();
  await page.evaluate('document.fonts.ready.then(() => true)');
  await expectNoBrokenBadges(page);
  await expectNoSidewaysScroll(page);
  await expectAccessible(page);
});
