import { expect, test } from '@playwright/test';
import { signIn } from '../support/accounts.ts';
import { sql } from '../support/db.ts';

const PREFIX = 'ספק גלילה';
/** A membership from supabase/seed/dummy.sql, in a registry the editor can see. */
const SEEDED_MEMBERSHIP = 'd7000000-0000-0000-0000-000000000001';

// The catalog lists only suppliers with a registry membership, so each joins the seeded one.
test.beforeAll(() => {
  sql(`with added as (
      insert into public.suppliers (id, display_name, entity_kind)
      select gen_random_uuid(), '${PREFIX} ' || lpad(n::text, 3, '0'), 'company'
      from generate_series(1, 45) n
      returning id)
    insert into public.memberships (supplier_id, registry_version_id, registry_field_id)
    select added.id, m.registry_version_id, m.registry_field_id
    from added, public.memberships m where m.id = '${SEEDED_MEMBERSHIP}'`);
});

test.afterAll(() => {
  const ours = `select id from public.suppliers where display_name like '${PREFIX} %'`;
  sql(`delete from public.memberships where supplier_id in (${ours})`);
  sql(`delete from public.suppliers where display_name like '${PREFIX} %'`);
});

test('going back from a supplier returns to the same place in the catalog', async ({ page }) => {
  await signIn(page, 'editor');
  // Without a search the catalog opens on the guided questions, so search for the test suppliers.
  await page.goto(`/#/catalog?q=${encodeURIComponent(PREFIX)}`);
  const cards = page.getByRole('link', { name: new RegExp(PREFIX) });
  await expect(cards.nth(40)).toBeAttached();
  const card = cards.nth(35);
  await card.scrollIntoViewIfNeeded();
  const name = (await card.getAttribute('aria-label')) ?? '';
  await card.click();
  // The catalog has an h1 too, so wait for the supplier address first.
  await expect(page).toHaveURL(/#\/supplier\//);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/#\/catalog\?/);
  await expect(page.getByRole('link', { name, exact: true })).toBeInViewport();
});
