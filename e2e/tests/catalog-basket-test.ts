import { expect, test } from '@playwright/test';
import { signIn } from '../support/accounts.ts';
import { expectNoSidewaysScroll } from '../support/screen-checks.ts';

test('a member adds a supplier from a row and the request bar fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'editor');
  await page.goto('/#/catalog?all=1');
  const add = page.getByRole('button', { name: /^הוספת .+ לבקשה$/ }).first();
  await add.click();
  await expect(page.getByRole('button', { name: /בבקשה, להוצאה$/ }).first()).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const bar = page.getByRole('region', { name: 'בקשת התקשרות' });
  await expect(bar.getByRole('link', { name: 'המשך לבקשת התקשרות' })).toBeInViewport();
  await expectNoSidewaysScroll(page);
  await bar.getByRole('button', { name: 'ניקוי' }).click();
  await expect(bar).toBeHidden();
});
