import { expect, test } from '@playwright/test';
import { signIn } from '../support/accounts.ts';

// Only the built page has the Content-Security-Policy, so only here can it stop a screen (#507).
test('the guide opens with its pictures, and a pick leads to the next screen', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await signIn(page, 'editor');
  await page.goto('/#/guide');
  await expect(page.getByRole('heading', { level: 1, name: 'מה תרצה לבצע?' })).toBeVisible();
  await expect(page.locator('[data-scene] svg')).toHaveCount(5);

  await page.getByRole('link', { name: /^רכישת טובין \(/ }).click();
  await expect(page.getByRole('heading', { name: 'מה הסכום?' })).toBeVisible();
  await page.getByRole('list', { name: 'אפשרויות' }).getByRole('link').nth(1).click();
  await expect(page).toHaveURL(/path=/);
  await expect(page.getByText(/^נשאר/)).toBeVisible();
  await expect(page.locator('[data-scene] svg').first()).toBeVisible();
  await page.getByRole('link', { name: 'חזרה' }).click();
  await expect(page.getByRole('heading', { name: 'מה הסכום?' })).toBeVisible();

  // To the end by the first option every time: the finish cannot be missed (#540).
  const finish = page.getByRole('heading', { level: 1, name: 'סיימת!' });
  const options = page.getByRole('list', { name: 'אפשרויות' }).getByRole('link');
  const wayOn = page.getByRole('link', { name: /^(ממשיכים|סיימתי)$/ });
  await expect(async () => {
    if (!(await finish.isVisible())) await options.or(wayOn).first().click({ timeout: 1000 });
    await expect(finish).toBeVisible({ timeout: 500 });
  }).toPass();
  await expect(page.getByRole('link', { name: 'כל התהליכים' })).toBeVisible();
  expect(errors).toEqual([]);
});
