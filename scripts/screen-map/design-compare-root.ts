// Which part of the mockup to snapshot. Screen checks snapshot the `main` landmark
// (e2e/support/screen-checks.ts), so a mockup's header, navigation and footer outside `main`
// must stay out of the comparison. A mockup without `main` is compared whole.

interface Snapshotting {
  count(): Promise<number>;
  first(): { ariaSnapshot(): Promise<string> };
}

export interface MockupPage {
  getByRole(role: 'main'): Snapshotting;
  locator(selector: 'body'): { ariaSnapshot(): Promise<string> };
}

/** The accessibility snapshot of the mockup's `main`, or of its body when it has none. */
export async function mockupSnapshot(page: MockupPage): Promise<string> {
  const main = page.getByRole('main');
  if ((await main.count()) > 0) return main.first().ariaSnapshot();
  return page.locator('body').ariaSnapshot();
}
