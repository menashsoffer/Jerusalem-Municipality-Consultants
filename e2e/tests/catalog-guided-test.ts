import { expect, test } from '@playwright/test';
import { signIn } from '../support/accounts.ts';

test('a member answers the category and unit questions, and the search survives a supplier visit', async ({
  page,
}) => {
  await signIn(page, 'editor');
  await page.goto('/#/catalog');
  await expect(page.getByRole('heading', { name: 'מה אתה מחפש?' })).toBeVisible();

  await page
    .getByRole('button', { name: /, \d+ ספקים$/ })
    .first()
    .click();
  await expect(page).toHaveURL(/#\/catalog\?cat=/);
  const question = page.getByRole('group', { name: 'באיזו יחידה?' });
  await expect(question.getByRole('button', { name: 'לא משנה' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await question
    .getByRole('button', { name: /, \d+ ספקים$/ })
    .first()
    .click();
  await expect(page).toHaveURL(/cat=.*&unit=/);
  await expect(
    page.getByRole('list', { name: 'התשובות שנבחרו' }).getByRole('listitem'),
  ).toHaveCount(2);

  const more = page.getByRole('button', { name: 'עוד מסננים' });
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await more.click();

  await page
    .getByRole('link', { name: /^פרטי ספק:/ })
    .first()
    .click();
  // The catalog has an h1 too, so wait for the supplier address before going back.
  await expect(page).toHaveURL(/#\/supplier\//);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/cat=.*&unit=/);

  // The category pill comes first; removing it removes the unit too.
  await page
    .getByRole('button', { name: /^הסרת התשובה/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { name: 'מה אתה מחפש?' })).toBeVisible();
});
