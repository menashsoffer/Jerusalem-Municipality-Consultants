import { useEffect, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { IconButton } from '../../ui/icon-button.tsx';
import { ask } from './api/ask.ts';
import { AssistantChat } from './assistant-chat.tsx';
import { Starter } from './starter.tsx';
import {
  MIN_WIDTH,
  maxWidth,
  readWidth,
  saveWidth,
  widthFromKey,
  widthFromPointer,
} from './model/panel-width.ts';
import styles from './assistant-panel.module.css';

const TITLE = 'מנש, העוזר של האתר';

function storage(): Storage | null {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

const viewport = () => globalThis.innerWidth;

/** The page shrinks beside the open panel: shell.css reads these from the root element. */
function usePageBeside(width: number): void {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.assistantPanel = '';
    root.style.setProperty('--assistant-panel-size', `${String(width)}px`);
    return () => {
      delete root.dataset.assistantPanel;
      root.style.removeProperty('--assistant-panel-size');
    };
  }, [width]);
}

function usePanelWidth() {
  const [width, setWidth] = useState(() => readWidth(storage(), viewport()));
  const change = (next: number) => {
    setWidth(next);
    saveWidth(storage(), next);
  };
  return { width, change };
}

/** The edge between page and panel: drag it, or use the arrow keys, Home and End. */
function Edge({ width, change }: ReturnType<typeof usePanelWidth>) {
  function drag(event: PointerEvent<HTMLDivElement>): void {
    if (event.buttons !== 1) return;
    change(widthFromPointer(event.clientX, viewport()));
  }
  function key(event: KeyboardEvent<HTMLDivElement>): void {
    const next = widthFromKey(event.key, width, viewport());
    if (next === null) return;
    event.preventDefault();
    change(next);
  }
  return (
    <div
      className={styles.edge}
      role="slider"
      aria-orientation="horizontal"
      aria-label="רוחב העוזר"
      aria-valuemin={MIN_WIDTH}
      aria-valuemax={maxWidth(viewport())}
      aria-valuenow={width}
      tabIndex={0}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={drag}
      onKeyDown={key}
    />
  );
}

/** Wide screens: מנש beside the page, which stays in use; the edge between them can be moved. */
export function AssistantPanel({
  asker = ask,
  onClose,
}: {
  asker?: typeof ask;
  onClose: () => void;
}) {
  const size = usePanelWidth();
  usePageBeside(size.width);
  const wide = size.width >= maxWidth(viewport());
  return (
    <aside className={styles.panel} aria-label={TITLE}>
      <Edge {...size} />
      <header className={styles.head}>
        <h2 className={styles.title}>{TITLE}</h2>
        <IconButton
          icon={wide ? 'open' : 'back'}
          label={wide ? 'הקטנת העוזר והצגת העמוד' : 'הרחבת העוזר'}
          onClick={() => {
            size.change(wide ? readWidth(null, viewport()) : maxWidth(viewport()));
          }}
        />
        <IconButton icon="close" label="סגירת העוזר" onClick={onClose} />
      </header>
      <AssistantChat asker={asker} starter={(onAsk) => <Starter ask={onAsk} />} />
    </aside>
  );
}
