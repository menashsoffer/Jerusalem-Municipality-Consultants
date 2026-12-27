import { lazy, Suspense, useState, useSyncExternalStore } from 'react';
import { Button } from '../../ui/button.tsx';
import { Dialog } from '../../ui/dialog.tsx';
import { useCatalogSnapshot } from '../../data/react-catalog.ts';
import { ask } from './api/ask.ts';
import { AssistantChat, AVATAR } from './assistant-chat.tsx';
import { Starter } from './starter.tsx';
import { useRoomForLauncher, useScrolledAway } from './use-scrolled.ts';
import styles from './assistant.module.css';

const DIALOG_ID = 'assistant-chat';
/** Below this width (64rem) the chat opens as a dialog instead of a panel. */
const WIDE_QUERY = '(width >= 64rem)';
// Loaded on the first click: the first screen does not need it.
const AssistantPanel = lazy(async () => ({
  default: (await import('./assistant-panel.tsx')).AssistantPanel,
}));
const LABEL = 'שיחה עם מנש, העוזר של האתר';

function subscribe(change: () => void): () => void {
  // jsdom has no matchMedia: tests see the phone layout.
  if (typeof globalThis.matchMedia !== 'function') return () => undefined;
  const query = globalThis.matchMedia(WIDE_QUERY);
  query.addEventListener('change', change);
  return () => {
    query.removeEventListener('change', change);
  };
}

const isWide = () =>
  typeof globalThis.matchMedia === 'function' && globalThis.matchMedia(WIDE_QUERY).matches;

/** True on a screen wide enough for the page and מנש side by side. */
export function useWide(): boolean {
  return useSyncExternalStore(subscribe, isWide, () => false);
}

function Face() {
  return (
    <>
      <span className={styles.ring}>
        <img className={styles.avatar} src={AVATAR} alt="" width={128} height={128} />
      </span>
      <span aria-hidden="true">מנש</span>
    </>
  );
}

/** Phones and narrow windows: the chat opens as a dialog over the page. */
function DialogChat({ asker }: { asker: typeof ask }) {
  useRoomForLauncher();
  const compact = useScrolledAway();
  return (
    <>
      <Button
        variant="plain"
        className={styles.launcher}
        data-compact={compact || undefined}
        command={{ target: DIALOG_ID, action: 'show-modal' }}
        aria-label={LABEL}
      >
        <Face />
      </Button>
      <Dialog id={DIALOG_ID} title="מנש, העוזר של האתר">
        <AssistantChat
          asker={asker}
          className={styles.inDialog}
          starter={(onAsk) => <Starter ask={onAsk} />}
        />
      </Dialog>
    </>
  );
}

/** Wide screens: the button opens מנש as a side panel beside the page (Menash, 27.12.2026). */
function PanelChat({ asker }: { asker: typeof ask }) {
  const [open, setOpen] = useState(false);
  const compact = useScrolledAway();
  useRoomForLauncher();
  if (open)
    return (
      <Suspense>
        <AssistantPanel
          asker={asker}
          onClose={() => {
            setOpen(false);
          }}
        />
      </Suspense>
    );
  return (
    <Button
      variant="plain"
      className={styles.launcher}
      data-compact={compact || undefined}
      aria-label={LABEL}
      onClick={() => {
        setOpen(true);
      }}
    >
      <Face />
    </Button>
  );
}

/**
 * The "מנש" button and its chat, on every staff page but the chat home (which is the chat).
 * Administrators only until Menash opens it to others (spec, decision 3).
 */
export function AssistantLauncher({
  asker = ask,
  hidden = false,
}: {
  asker?: typeof ask;
  hidden?: boolean;
}) {
  const access = useCatalogSnapshot()?.access;
  const wide = useWide();
  if (hidden || access?.state !== 'active' || !access.admin) return null;
  return wide ? <PanelChat asker={asker} /> : <DialogChat asker={asker} />;
}
