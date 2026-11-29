import { expect, test } from '@playwright/test';
import { signIn } from '../support/accounts.ts';
import { sql } from '../support/db.ts';

const PREFIX = 'ספק גלילה';

test.beforeAll(() => {
  sql(`insert into public.suppliers (id, display_name, entity_kind)
    select gen_random_uuid(), '${PREFIX} ' || lpad(n::text, 3, '0'), 'company'
    from generate_series(1, 45) n`);
});

test.afterAll(() => {
  sql(`delete from public.suppliers where display_name like '${PREFIX} %'`);
});

test('going back from a supplier returns to the same place in the catalog', async ({ page }) => {
  await signIn(page, 'editor');
  await page.goto('/#/catalog');
  const cards = page.getByRole('link', { name: new RegExp(PREFIX) });
  await expect(cards.nth(40)).toBeAttached();
  const card = cards.nth(35);
  await card.scrollIntoViewIfNeeded();
  const name = (await card.innerText()).split('\n')[0] ?? '';
  await card.click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('link', { name: new RegExp(name.trim()) }).first()).toBeInViewport();
});
