import { freshToken } from '../../../data/rpc.ts';
import { saveMembership, writeContext } from '../../../data/site.ts';
import type { WriteContext } from '../../../data/write-context.ts';

export { IDLE, saveAndRefresh, status } from '../../../data/save-change.ts';
export type { SaveResult, StatusChange } from '../../../data/save-change.ts';

export const membership = (payload: Record<string, string>) => (token: string) =>
  saveMembership(token, payload);

export async function loadWriteContext(): Promise<WriteContext> {
  return writeContext(await freshToken());
}
