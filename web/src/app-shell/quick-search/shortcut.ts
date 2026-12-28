import { getAccess } from '../../data/site.ts';
import type { SiteRouter } from './quick-search.tsx';

/** Ctrl+K, or Cmd+K on a Mac. The key's place on the keyboard, so it works in Hebrew too. */
export function isShortcut(event: KeyboardEvent): boolean {
  const modifier = event.ctrlKey !== event.metaKey;
  return modifier && !event.altKey && !event.shiftKey && event.code === 'KeyK';
}

/** Opens the quick search from any staff screen; its code loads on first use (#513). */
export function listenForQuickSearch(win: Window, router: SiteRouter): void {
  win.addEventListener('keydown', (event) => {
    if (!isShortcut(event) || getAccess()?.state !== 'active') return;
    // The browser's own Ctrl+K leaves the page for a web search.
    event.preventDefault();
    if (win.document.querySelector('dialog[open]')) return;
    void import('./open.tsx').then(
      (m) => {
        m.openQuickSearch(router);
      },
      () => undefined,
    );
  });
}
