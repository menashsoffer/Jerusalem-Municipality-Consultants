import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';

import { QuickSearch, QUICK_SEARCH, type SiteRouter } from './quick-search.tsx';

let root: Root | undefined;

/** Its own React root: the site's frame loads first and has no room for it (size budget). */
export function openQuickSearch(router: SiteRouter): void {
  if (!root) {
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  }
  const current = root;
  flushSync(() => {
    // A new key each time: the search starts empty.
    current.render(<QuickSearch key={performance.now()} router={router} />);
  });
  const dialog = document.getElementById(QUICK_SEARCH);
  if (!(dialog instanceof HTMLDialogElement)) return;
  dialog.showModal();
  dialog.querySelector('input')?.focus();
}
