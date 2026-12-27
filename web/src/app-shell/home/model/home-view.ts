import { useSyncExternalStore } from 'react';

// Which home an administrator sees: the chat (Menash, 27.12.2026) or the pages home.
export type HomeView = 'chat' | 'pages';

const KEY = 'home-view';
let chosen: HomeView | null = null;
const listeners = new Set<() => void>();

function storage(): Storage | null {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

export function readHomeView(store: Pick<Storage, 'getItem'> | null = storage()): HomeView {
  return store?.getItem(KEY) === 'pages' ? 'pages' : 'chat';
}

export function setHomeView(view: HomeView): void {
  chosen = view;
  try {
    storage()?.setItem(KEY, view);
  } catch {
    /* Not remembered in private mode; `chosen` holds until the page reloads. */
  }
  for (const listener of listeners) listener();
}

function subscribe(change: () => void): () => void {
  listeners.add(change);
  return () => {
    listeners.delete(change);
  };
}

export function useHomeView(): HomeView {
  return useSyncExternalStore(
    subscribe,
    () => chosen ?? readHomeView(),
    () => 'chat',
  );
}
