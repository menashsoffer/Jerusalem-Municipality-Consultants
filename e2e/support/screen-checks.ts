import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page } from '@playwright/test';

// The page's own code runs as text, since the browser tests are typed without the DOM library.
const WIDTHS = '[document.documentElement.scrollWidth, document.documentElement.clientWidth]';

/** The page is no wider than the screen: nothing is cut off or needs a sideways scroll. */
export async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const [width, screen] = await page.evaluate<[number, number]>(WIDTHS);
  expect(width, 'the page is wider than the screen').toBeLessThanOrEqual(screen);
}

// Inline elements with a border, such as status badges, that the line breaks in two.
const BROKEN_BADGES = `[...document.querySelectorAll('body *')]
  .filter((el) => {
    const style = getComputedStyle(el);
    return style.display === 'inline' && parseFloat(style.borderTopWidth) > 0
      && el.getClientRects().length > 1;
  })
  .map((el) => el.textContent.trim())`;

/**
 * No badge is split across two lines, cut at its edge (the threshold badge, 1.12.2026).
 * A badge needs `display: inline-block` or a flex parent so that it moves down whole.
 */
export async function expectNoBrokenBadges(page: Page): Promise<void> {
  const broken = await page.evaluate<string[]>(BROKEN_BADGES);
  expect(broken, 'a badge is split across two lines').toEqual([]);
}

/**
 * No button shows a saving state that nobody started (the stuck "שומר…" of 25.11.2026).
 * Buttons and links without a name are axe's button-name and link-name rules.
 */
export async function expectNothingSaving(page: Page): Promise<void> {
  await expect(page.locator('[data-pending]'), 'a button is saving without a press').toHaveCount(0);
}

/** Accessibility by axe-core: names, labels, roles and colour contrast (WCAG 2.2 AA). */
export async function expectAccessible(page: Page, within?: string): Promise<void> {
  let builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']);
  if (within) builder = builder.include(within);
  const { violations } = await builder.analyze();
  const found = violations.map(
    (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
  expect(found, 'accessibility problems found by axe').toEqual([]);
}

/**
 * The whole page against its approved picture. The window grows to the page's height instead of
 * Playwright's `fullPage`, which on a phone leaves a short page scrolled to its end every second
 * picture, and a scrolled page draws the מנש button small.
 */
async function expectWholePage(
  page: Page,
  picture: string,
  options: { mask: Locator[] },
): Promise<void> {
  const size = page.viewportSize();
  if (!size) throw new Error('the page has no viewport');
  const height = await page.evaluate<number>('document.documentElement.scrollHeight');
  await page.setViewportSize({ ...size, height: Math.max(size.height, height) });
  await expect(page).toHaveScreenshot(picture, options);
  await page.setViewportSize(size);
}

/**
 * All the checks, then the accessibility tree and the picture compared with the approved ones in
 * e2e/screens/baseline. The tree (`*.aria.yml`) feeds the screen map's buttons and fields
 * (documentation/screen-map-spec-he.md). `within` is the CSS selector of an open dialog, to
 * check and photograph only that.
 */
export async function checkScreen(page: Page, name: string, within?: string): Promise<void> {
  await page.evaluate('document.fonts.ready.then(() => true)');
  await expectNoSidewaysScroll(page);
  await expectNoBrokenBadges(page);
  await expectNothingSaving(page);
  await expectAccessible(page, within);
  const tree = within ? page.locator(within) : page.getByRole('main');
  await expect(tree).toMatchAriaSnapshot({ name: `${name}.aria.yml` });
  const options = { mask: [page.locator('[data-volatile]')] };
  if (within) await expect(page.locator(within)).toHaveScreenshot(`${name}.png`, options);
  else await expectWholePage(page, `${name}.png`, options);
}
