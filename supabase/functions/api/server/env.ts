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
/** Where local auth signs from: the host address of `[api] port` in supabase/config.toml. */
const LOCAL_ISSUER = 'http://127.0.0.1:54321/auth/v1';

/**
 * Hosted, tokens name the project URL the function also sees. In the local stack the
 * function sees the gateway inside Docker while auth signs with the address on the host.
 */
function issuerOf(url: string): string {
  return url === LOCAL_GATEWAY ? LOCAL_ISSUER : `${url}/auth/v1`;
}

/**
 * The local stack names the database container supabase_db_<project>, which the Edge
 * Runtime's resolver refuses for its underscores; the same container is also called db.
 */
function databaseOf(url: string, dbUrl: string): string {
  if (url !== LOCAL_GATEWAY) return dbUrl;
  return dbUrl.replace(/@supabase_db_[\w-]+:/u, '@db:');
}

export function apiEnv(read: ReadEnv): ApiEnv | null {
  const url = read('SUPABASE_URL')?.replace(/\/$/u, '');
  const dbUrl = read('SUPABASE_DB_URL');
  return url && dbUrl ? { url, dbUrl: databaseOf(url, dbUrl), issuer: issuerOf(url) } : null;
}
