// What loads after the first screen, so none of it counts toward the initial bundle.
import { startMonitoring } from '../data/monitoring.ts';
import type { SiteRouter } from './quick-search/quick-search.tsx';
import { listenForQuickSearch } from './quick-search/shortcut.ts';

type Monitoring = Parameters<typeof startMonitoring>[0];

export function afterStart(site: Monitoring & { router: SiteRouter }): void {
  startMonitoring(site);
  listenForQuickSearch(site.win, site.router);
}
