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
      await expect(page.getByRole('button', { name: 'מה מחכה לי?', exact: true })).toBeVisible();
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

test('the account card shows the stored name and opens the personal area', async ({ page }) => {
  await page.goto('/#/catalog?all=1');
  await expect(page.getByRole('link', { name: /חברת דמה הנדסה/ }).first()).toBeVisible();
  const card = page.getByRole('link', { name: 'מנהלת בדיקות, האזור האישי' });
  await card.click();
  await expect(page.getByRole('button', { name: 'יציאה מהמערכת' }).first()).toBeVisible();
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

test('the top bar has no search; searching starts on home or the catalog', async ({ page }) => {
  await page.goto('/#/engagement');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const banner = page.getByRole('banner');
  await expect(banner.getByRole('searchbox')).toHaveCount(0);
  await expect(banner.getByRole('button', { name: 'חיפוש מהיר' })).toHaveCount(0);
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

// Menash's phone, 1.12.2026: the info bubble beside "מזהה רשמי" ran past the screen's left edge
// and pushed the whole page sideways. The bubble must stay on the screen and wrap instead.
// Checked on a narrow phone (360px, as many Android phones are), where the old bubble ran out.
test('a field info bubble stays on the screen and does not push the page sideways', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'a phone check');
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/#/supplier/new');
  await heading(/הוספת ספק/)(page);
  await page.getByRole('button', { name: 'הסבר על השדה מזהה רשמי' }).click();
  // The bubble repeats the field's description, so it is hidden from readers; find it by that.
  const bubble = page.locator('[aria-hidden="true"]', { hasText: '5 עד 9 ספרות' });
  await expect(bubble).toBeVisible();
  const box = await bubble.boundingBox();
  const width = page.viewportSize()?.width ?? 0;
  expect(box, 'the bubble has no box').not.toBeNull();
  expect(box?.x, 'the bubble starts before the screen').toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? 0), 'the bubble ends after the screen').toBeLessThanOrEqual(
    width,
  );
  await expectNoSidewaysScroll(page);
});

test('the pages home is one click from the chat home', async ({ page }) => {
  await page.clock.setFixedTime(morningToday());
  await page.goto('/#/');
  await page.getByRole('button', { name: 'תצוגת עמודים' }).click();
  await expect(page.getByRole('heading', { name: 'מחכה לך' })).toBeVisible();
  await checkScreen(page, 'home-pages');
});

test('מנש opens beside the page on a desktop and over it on a phone', async ({ page }) => {
  await page.goto('/#/thresholds');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'שיחה עם מנש, העוזר של האתר' }).click();
  await expect(page.getByLabel('השאלה שלך')).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  const edge = page.getByRole('slider', { name: 'רוחב העוזר' });
  if ((page.viewportSize()?.width ?? 0) < 1024) {
    await expect(edge).toHaveCount(0);
    return;
  }
  const before = await page.getByRole('main').boundingBox();
  const grip = await edge.boundingBox();
  if (!before || !grip) throw new Error('the page and the edge must be on screen');
  const x = grip.x + grip.width / 2;
  await page.mouse.move(x, 300);
  await page.mouse.down();
  await page.mouse.move(x + 120, 300, { steps: 4 });
  await page.mouse.up();
  const after = await page.getByRole('main').boundingBox();
  expect(before.width - (after?.width ?? 0)).toBeGreaterThan(100);
});
