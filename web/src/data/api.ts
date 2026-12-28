// Calls to the api Edge Function (decision 0007, server-layer guide). The same token, error
// answers (`invalid:<key>`, `reason:<key>`) and read retry as the PostgREST reads in client.ts.
import type { ZodType } from 'zod';
import { tagRequest } from '../lib/telemetry.ts';
import {
  DataError,
  failedResponse,
  READ_RETRY_MS,
  REQUEST_TIMEOUT_MS,
  unanswered,
} from './client.ts';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './environment.ts';
import { authorized } from './rpc.ts';

export type ApiPath =
  | 'engagements/create'
  | 'engagements/update'
  | 'engagements/cancel'
  | 'approaches/record'
  | 'approaches/extend'
  | 'approaches/answer'
  | 'approaches/list'
  | 'approaches/last'
  | 'approaches/award'
  | 'suppliers/status'
  | 'suppliers/cancel-change'
  | 'suppliers/check-change'
  | 'suppliers/submit-change'
  | 'suppliers/decide-change'
  | 'suppliers/detail'
  | 'suppliers/save-membership'
  | 'supplier-accounts/invite'
  | 'supplier-accounts/decide'
  | 'supplier-accounts/revoke'
  | 'supplier-accounts/area'
  | 'supplier-accounts/link-queue'
  | 'supplier-accounts/documents/queue'
  | 'supplier-accounts/documents/decide'
  | 'admin-queues/identifier-candidates/decide'
  | 'admin-queues/threshold-proposals/decide'
  | 'admin-queues/category-requests/decide'
  | 'access/profiles/decide'
  | 'access/grants'
  | 'access/grants/revoke'
  | 'access/changes/decide'
  | 'access/changes/cancel'
  | 'access/profiles/approve'
  | 'access/changes/request'
  | 'registries/memberships/decide'
  | 'identifiers/kinds/suggest'
  | 'identifiers/kinds/decide'
  | 'usage/summary'
  | 'admin-queues/inbox'
  | 'admin-queues/inbox/decide'
  | 'admin-queues/addresses'
  | 'admin-queues/load-control'
  | 'admin-queues/error-cases'
  | 'overview/home'
  | 'overview/admin'
  | 'overview/search'
  | 'registries/reviews'
  | 'registries/review'
  | 'registries/validity'
  | 'imports/excel/stage'
  | 'imports/excel/decide'
  | 'imports/excel/apply'
  | 'portal/me'
  | 'portal/find-supplier'
  | 'portal/link-request'
  | 'portal/invites/accept'
  | 'portal/supplier'
  | 'portal/changes'
  | 'portal/changes/propose'
  | 'portal/changes/cancel'
  | 'portal/documents'
  | 'portal/documents/save'
  | 'portal/approaches'
  | 'portal/approaches/answer'
  | 'portal/approaches/withdraw'
  | 'portal/members'
  | 'portal/members/invite'
  | 'portal/members/cancel-invite'
  | 'portal/members/remove'
  | 'guide/index'
  | 'guide/process'
  | 'guide/search';

/** Routes the api function serves as GET; every other path is a POST with a JSON body. */
const GETS: ReadonlySet<ApiPath> = new Set([
  'supplier-accounts/link-queue',
  'supplier-accounts/documents/queue',
  'admin-queues/inbox',
  'admin-queues/addresses',
  'admin-queues/load-control',
  'admin-queues/error-cases',
  'overview/home',
  'overview/admin',
  'registries/reviews',
  'portal/me',
  'guide/index',
]);

/** Reads that fail in a way that may pass are sent once more; writes never are. */
const READS: ReadonlySet<ApiPath> = new Set([
  'approaches/list',
  'approaches/last',
  'supplier-accounts/area',
  'suppliers/detail',
  'registries/review',
  'usage/summary',
  'portal/find-supplier',
  'portal/supplier',
  'portal/changes',
  'portal/documents',
  'portal/members',
  'portal/approaches',
  'guide/process',
  ...GETS,
]);

export interface ApiDeps {
  fetcher?: typeof fetch;
  pause?: (ms: number) => Promise<void>;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

interface Call {
  path: ApiPath;
  body: unknown;
}

/** A GET sends its body's fields as the query string (`?days=30`); `null` fields are left out. */
function urlOf({ path, body }: Call): string {
  const url = new URL(`${SUPABASE_URL}/functions/v1/api/${path}`);
  if (!GETS.has(path) || typeof body !== 'object' || body === null) return url.toString();
  for (const [key, value] of Object.entries(body)) {
    if (value !== null && value !== undefined) url.searchParams.set(key, String(value));
  }
  return url.toString();
}

async function send(call: Call, token: string, fetcher: typeof fetch) {
  const { path, body } = call;
  let response: Response;
  try {
    const headers = { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` };
    const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    const url = urlOf(call);
    response = GETS.has(path)
      ? await fetcher(url, { method: 'GET', headers, signal })
      : await fetcher(url, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal,
        });
  } catch (error) {
    throw unanswered(error);
  }
  if (!response.ok) throw await failedResponse(response);
  if (response.status === 204) return null;
  try {
    return (await response.json()) as unknown;
  } catch {
    throw new DataError(0);
  }
}

async function sendOnce(call: Call, deps: Required<ApiDeps>) {
  const attempt = () => authorized((token) => send(call, token, deps.fetcher));
  try {
    return await attempt();
  } catch (error) {
    if (!(READS.has(call.path) && error instanceof DataError && error.retryable)) throw error;
    if (error.kind === 'offline') throw error;
    await deps.pause(READ_RETRY_MS);
    return attempt();
  }
}

/** Calls /functions/v1/api/<path> (GET or POST, see GETS); the answer is checked by the schema. */
export async function api<T>(call: Call, schema: ZodType<T>, deps: ApiDeps = {}): Promise<T> {
  const full = { fetcher: deps.fetcher ?? fetch, pause: deps.pause ?? wait };
  try {
    return schema.parse(await sendOnce(call, full));
  } catch (error) {
    throw tagRequest(error, call.path);
  }
}
