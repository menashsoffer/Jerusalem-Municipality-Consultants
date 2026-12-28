// Entry of the site: one React page for the catalog, supplier screens and admin screens.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { AppRouter, createAdminRouter } from './app-shell/router.tsx';
import { prepareAdmin } from './features/auth/api/bootstrap.ts';
import { PageLoader } from './ui/logo-dots.tsx';
import { setAdminSession, getAdminSession, installKeeper } from './data/rpc.ts';
import { browserKeeper, endedStart, watchSession } from './app-shell/session-watch.ts';
import { eventApiRequest, getAccess } from './data/site.ts';
import { signalBootFailed, signalBootReady } from './lib/boot-signal.ts';
import { EventBatcher } from './lib/tracker.ts';
import { setTelemetryReporter, reportBoundaryError } from './lib/telemetry.ts';
import type { TelemetryEvent } from './lib/vitals-model.ts';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/select.css';
import './app-shell/shell.css';

const root = document.getElementById('root');
if (!root) throw new Error('The page has no #root element.');

const batcher = new EventBatcher<TelemetryEvent>(window, (events) => {
  const session = getAdminSession(),
    access = getAccess();
  return session && session.exp > Date.now() && access?.member && access.state === 'active'
    ? eventApiRequest('usage/telemetry', session.token, events)
    : null;
});
// Errors wait for the monitoring chunk, which adds their details; without it they go as is.
const plain = (event: TelemetryEvent) => {
  batcher.add(event);
};
const mounted = createRoot(root, {
  onUncaughtError: (error) => {
    reportBoundaryError(error, 'root');
  },
});
mounted.render(<PageLoader label="טוען את האתר…" />);
try {
  const keeper = browserKeeper();
  installKeeper(keeper);
  const initialized = await prepareAdmin({
    location: window.location,
    history: window.history,
    storage: window.localStorage,
  });
  setAdminSession(initialized.session, initialized.message);
  // A browser opened after the access token expired renews it before any screen loads.
  const renewed = await keeper.fresh().catch(() => keeper.current());
  const ended = initialized.session !== null && renewed === null;
  const start = ended ? endedStart(window.location.hash) : initialized.next;
  if (start) window.history.replaceState(null, '', `#${start}`);
  const router = createAdminRouter();
  watchSession(keeper, router);
  // Tracking and the quick search load after the first screen, outside the initial bundle.
  void import('./app-shell/after-start.ts').then(
    (m) => {
      m.afterStart({ win: window, router, telemetry: batcher });
    },
    () => {
      setTelemetryReporter(plain);
    },
  );
  mounted.render(
    <StrictMode>
      <AppRouter router={router} />
    </StrictMode>,
  );
  signalBootReady();
} catch (error) {
  setTelemetryReporter(plain);
  reportBoundaryError(error, 'bootstrap');
  signalBootFailed();
}
