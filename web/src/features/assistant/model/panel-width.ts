// The width of מנש's side panel on wide screens: kept between a readable chat and a usable page.

export const MIN_WIDTH = 320;
/** The page beside the panel never gets narrower: the navigation bar needs this much. */
export const MIN_PAGE = 640;
export const DEFAULT_WIDTH = 440;
/** One arrow key press on the edge. */
export const STEP = 40;
const KEY = 'assistant-panel-width';

/** The widest the panel may be in this viewport. */
export function maxWidth(viewport: number): number {
  return Math.max(MIN_WIDTH, viewport - MIN_PAGE);
}

export function clampWidth(width: number, viewport: number): number {
  if (!Number.isFinite(width)) return Math.min(DEFAULT_WIDTH, maxWidth(viewport));
  return Math.round(Math.min(Math.max(width, MIN_WIDTH), maxWidth(viewport)));
}

/**
 * The panel sits at the inline end, the left in Hebrew, so its width is the pointer's distance
 * from the left edge of the window.
 */
export function widthFromPointer(clientX: number, viewport: number): number {
  return clampWidth(clientX, viewport);
}

/** ArrowRight widens the panel (its edge moves right), ArrowLeft narrows it. */
export function widthFromKey(key: string, width: number, viewport: number): number | null {
  if (key === 'ArrowRight') return clampWidth(width + STEP, viewport);
  if (key === 'ArrowLeft') return clampWidth(width - STEP, viewport);
  if (key === 'Home') return MIN_WIDTH;
  if (key === 'End') return maxWidth(viewport);
  return null;
}

export function readWidth(storage: Pick<Storage, 'getItem'> | null, viewport: number): number {
  const stored = Number(storage?.getItem(KEY) ?? Number.NaN);
  return clampWidth(stored, viewport);
}

export function saveWidth(storage: Pick<Storage, 'setItem'> | null, width: number): void {
  try {
    storage?.setItem(KEY, String(width));
  } catch {
    /* Private mode or a full store: the width just is not remembered. */
  }
}
