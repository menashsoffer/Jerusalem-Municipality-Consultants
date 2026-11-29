import { expect, test } from '@playwright/test';

// The dev server serves src/main.tsx; the build names the entry assets/main-<hash>.js.
const MAIN_SCRIPT = /\/src\/main\.tsx|\/assets\/main-[^/]*\.js$/;

test('the boot screen shows when the main script fails to load', async ({ page }) => {
  await page.route(MAIN_SCRIPT, (route) => route.abort());
  await page.goto('/');
  await expect(page.getByRole('alert').filter({ hasText: 'האתר לא נפתח' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'טעינה מחדש' })).toBeVisible();
  await page.unroute(MAIN_SCRIPT);
  await page.getByRole('link', { name: 'פתיחה מהקטלוג' }).click();
  await expect(page).toHaveURL(/#\/catalog/);
});
