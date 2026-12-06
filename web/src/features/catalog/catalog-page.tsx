import { Suspense } from 'react';
import { Await, Link, useLoaderData } from 'react-router';
import { identity, permitted, type Identity } from '../../data/rpc.ts';
import { useCatalogSnapshot } from '../../data/react-catalog.ts';
import { DataError } from '../../data/client.ts';
import { Skeleton } from '../../ui/skeleton.tsx';
import { PageHeader } from '../../ui/page-header.tsx';
import controls from '../../ui/control.module.css';
import { israelToday } from './model/filters.ts';
import { CatalogBrowser } from './components/catalog-browser.tsx';
/** Start the catalog request in the loader, before mounting React content. */
export function loader() {
  const verified = identity();
  // Handled here so an early failure is not unhandled; the page reads `verified` and shows it.
  void verified.catch(() => undefined);
  return { verified, today: israelToday() };
}
function AccessCheck({ who }: { who: Identity }) {
  if (!who.access.member || who.access.state !== 'active') throw new DataError(403);
  return null;
}
function AddSupplier() {
  return (
    <Link to="/supplier/new" className={controls.secondary}>
      הוספת ספק
    </Link>
  );
}
export function CatalogPage() {
  const data = useLoaderData<typeof loader>(),
    state = useCatalogSnapshot();
  return (
    <>
      <PageHeader
        title="איתור ספקים"
        action={
          state?.access && permitted(state.access, ['editor', 'unit_manager']) ? (
            <AddSupplier />
          ) : null
        }
      />
      <Suspense
        fallback={state?.catalog ? null : <Skeleton shape="cards" label="טוען את רשימת הספקים…" />}
      >
        <Await resolve={data.verified}>{(who) => <AccessCheck who={who} />}</Await>
      </Suspense>
      {state?.catalog && <CatalogBrowser key={state.userId} state={state} today={data.today} />}
    </>
  );
}
