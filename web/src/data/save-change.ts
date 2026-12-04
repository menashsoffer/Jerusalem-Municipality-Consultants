// Saving a change through the api function and refreshing what every screen shows. Shared by
// the supplier page and the assistant's proposal cards, so both send the same request.
import { api } from './api.ts';
import { freshToken } from './rpc.ts';
import { z } from './zod.ts';
import { loadSnapshot } from './site.ts';
import { refreshScreen, type Key } from './screen-data.ts';

export interface SaveResult {
  message: string;
  error: string;
}
export const IDLE: SaveResult = { message: '', error: '' };

/**
 * Runs a write, then refreshes the shared catalog so every screen sees the change, and the
 * screen data under `changed` (the supplier's card), here and in other tabs.
 */
export async function saveAndRefresh(
  request: (token: string) => Promise<string>,
  changed: Key | null,
  saved: string | ((answer: string) => string),
): Promise<SaveResult> {
  let token: string;
  let answer: string;
  try {
    token = await freshToken();
    answer = await request(token);
  } catch (error) {
    return { message: '', error: error instanceof Error ? error.message : 'השמירה נכשלה.' };
  }
  try {
    await loadSnapshot(token);
    if (changed) await refreshScreen(changed);
  } catch {
    return {
      message: 'השינוי נשמר, אך התצוגה לא התרעננה. יש לרענן לפני ניסיון נוסף.',
      error: '',
    };
  }
  return { message: typeof saved === 'string' ? saved : saved(answer), error: '' };
}

/** Creates an engagement request as the caller; the api and the database decide who may. */
export const createEngagement = (body: Record<string, unknown>) => async () => {
  await api({ path: 'engagements/create', body }, z.object({ id: z.string() }));
  return '';
};

export interface StatusChange {
  active: boolean;
  reason?: string;
  source?: string;
  changedOn?: string;
}
/** Admin only; the database refuses anyone else and requires a reason and date to deactivate. */
export const status = (supplierId: string, change: StatusChange) => async () => {
  await api({ path: 'suppliers/status', body: { supplier: supplierId, ...change } }, z.null());
  return '';
};
