// The settings the api function needs, read in one place (server-layer guide, rule 15).
// The Edge Runtime injects both: SUPABASE_DB_URL never reaches the browser.

export interface ApiEnv {
  readonly url: string;
  readonly dbUrl: string;
  /** The `iss` that the project's auth server writes into its tokens. */
  readonly issuer: string;
}

export type ReadEnv = (name: string) => string | undefined;

/** The local CLI stack reaches its gateway by this name; nothing hosted is called that. */
const LOCAL_GATEWAY = 'http://kong:8000';

/**
 * Hosted, tokens name the project URL the function also sees. In the local stack the
 * function sees the gateway inside Docker while auth signs with the address on the host.
 */
function issuerOf(url: string, read: ReadEnv): string {
  const hostPort = read('SUPABASE_INTERNAL_HOST_PORT');
  if (url === LOCAL_GATEWAY && hostPort && /^\d+$/u.test(hostPort)) {
    return `http://127.0.0.1:${hostPort}/auth/v1`;
  }
  return `${url}/auth/v1`;
}

export function apiEnv(read: ReadEnv): ApiEnv | null {
  const url = read('SUPABASE_URL')?.replace(/\/$/u, '');
  const dbUrl = read('SUPABASE_DB_URL');
  return url && dbUrl ? { url, dbUrl, issuer: issuerOf(url, read) } : null;
}
