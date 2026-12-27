import { useEffect, useState } from 'react';

/** How far down the page has to be before the מנש button shrinks, in CSS pixels. */
export const SCROLL_AWAY = 80;

/**
 * True once the page is scrolled down from its top (Menash's choice 1ג, UX review #513): the
 * floating מנש button then shrinks to a small circle so it hides less of the page.
 */
export function useScrolledAway(): boolean {
  const [away, setAway] = useState(false);
  useEffect(() => {
    const check = () => {
      setAway(globalThis.scrollY > SCROLL_AWAY);
    };
    check();
    globalThis.addEventListener('scroll', check, { passive: true });
    return () => {
      globalThis.removeEventListener('scroll', check);
    };
  }, []);
  return away;
}

/** While the floating button shows, the page keeps room at its end so nothing stays under it. */
export function useRoomForLauncher(): void {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.assistantLauncher = '';
    return () => {
      delete root.dataset.assistantLauncher;
    };
  }, []);
}
