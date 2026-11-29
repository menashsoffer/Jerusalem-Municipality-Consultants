import { useEffect, useRef } from 'react';
import { Link, Outlet, ScrollRestoration, useLocation, useNavigation } from 'react-router';
import { AccountMenu } from './account-menu.tsx';
import { getScrollKey } from './scroll-key.ts';
import { BrandLogo } from './brand-logo.tsx';
import nav from './nav/nav.module.css';

const AREA_NAME = 'האזור האישי לספקים';

/**
 * The supplier area's own frame (supplier-portal-spec-he.md 6, navigation-spec-he.md 6): the
 * upper tier of the staff bar with the area's name and the account card, without staff tabs or
 * links, so a supplier never sees staff screens.
 */
export function SupplierAreaLayout() {
  const busy = useNavigation().state !== 'idle';
  const { pathname } = useLocation();
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    document.title = `${AREA_NAME} | עיריית ירושלים`;
    main.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
  }, [pathname]);
  return (
    <>
      <ScrollRestoration getKey={getScrollKey} />
      <header className="shell-header">
        <div className={nav.upper}>
          <Link to="/supplier-area" className={nav.brand}>
            <BrandLogo className={nav.logo} />
            <span className={nav.areaName}>{AREA_NAME}</span>
          </Link>
          <div aria-hidden="true" />
          <AccountMenu area="supplier" />
        </div>
        <div className="shell-stripe" aria-hidden="true" data-busy={busy || undefined} />
      </header>
      <main id="main" ref={main} className="shell-main" tabIndex={-1}>
        <Outlet />
      </main>
    </>
  );
}
