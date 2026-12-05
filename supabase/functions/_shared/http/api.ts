import type { ServerEnv } from './env.ts';
import type { RestResult } from './rest.ts';

// One call to the api Edge Function as the caller (server-layer guide): the caller's token,
// so the route and RLS decide what it may read. The same short timeout and answer as rest().

export interface ApiCall {
  readonly path: string;
  readonly body?: unknown;
  readonly method?: 'GET';
  readonly token: string;
}

const TIMEOUT_MS = 8000;

export async function callApi(
  env: ServerEnv,
  call: ApiCall,
  fetcher: typeof fetch,
): Promise<RestResult> {
  const get = call.method === 'GET';
  const auth = { apikey: env.publicKey, Authorization: `Bearer ${call.token}` };
  try {
    const response = await fetcher(`${env.url}/functions/v1/api/${call.path}`, {
      method: get ? 'GET' : 'POST',
      headers: get ? auth : { ...auth, 'Content-Type': 'application/json' },
      ...(get ? {} : { body: JSON.stringify(call.body) }),
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await response.text();
    return { status: response.status, body: text === '' ? null : (JSON.parse(text) as unknown) };
  } catch {
    return { status: 503, body: null };
  }
}
