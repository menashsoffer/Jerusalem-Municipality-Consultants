import { expect, test } from '@playwright/test';
import { signIn } from '../support/accounts.ts';
import { expectNoSidewaysScroll } from '../support/screen-checks.ts';

test('"+ לבקשה" opens the request with the supplier, on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'editor');
  await page.goto('/#/catalog?all=1');
  const add = page.getByRole('button', { name: /^הוספת .+ לבקשה$/ }).first();
  const label = (await add.getAttribute('aria-label')) ?? '';
  const name = label.replace(/^הוספת /u, '').replace(/ לבקשה$/u, '');
  await add.click();
  await expect(page).toHaveURL(/#\/engagement/u);
  await expect(page.getByRole('list', { name: 'ספקים בבקשה' })).toContainText(name);
  await expect(page.getByRole('region', { name: 'בקשת התקשרות' })).toHaveCount(0);
  await expectNoSidewaysScroll(page);
});

test('the request details buttons keep their labels on one line on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'editor');
  await page.goto('/#/catalog?all=1');
  await page
    .getByRole('button', { name: /^הוספת .+ לבקשה$/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'המשך', exact: true }).click();
  const form = page.getByRole('form', { name: 'פרטי הבקשה' });
  for (const name of [/^בדיקת מסלול/u, 'לשלב הקודם', 'ניקוי הפרטים']) {
    const box = await form.getByRole('button', { name }).boundingBox();
    expect(box?.height ?? 0).toBeLessThan(72);
    expect(box?.width ?? 0).toBeGreaterThan(80);
  }
  await expectNoSidewaysScroll(page);
});
