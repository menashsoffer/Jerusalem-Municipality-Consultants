// Calls to the api Edge Function (decision 0007, server-layer guide). The same token, error
// answers (`invalid:<key>`, `reason:<key>`) and read retry as rpc() through PostgREST.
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
  | 'suppliers/decide-change';

/** Reads that fail in a way that may pass are sent once more; writes never are. */
const READS: ReadonlySet<ApiPath> = new Set(['approaches/list', 'approaches/last']);

export interface ApiDeps {
  fetcher?: typeof fetch;
  pause?: (ms: number) => Promise<void>;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

interface Call {
  path: ApiPath;
  body: unknown;
}

async function send({ path, body }: Call, token: string, fetcher: typeof fetch) {
  let response: Response;
  try {
    response = await fetcher(`${SUPABASE_URL}/functions/v1/api/${path}`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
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

/** POST /functions/v1/api/<path>; the answer is checked against the schema. */
export async function api<T>(call: Call, schema: ZodType<T>, deps: ApiDeps = {}): Promise<T> {
  const full = { fetcher: deps.fetcher ?? fetch, pause: deps.pause ?? wait };
  try {
    return schema.parse(await sendOnce(call, full));
  } catch (error) {
    throw tagRequest(error, call.path);
  }
}
