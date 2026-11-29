// The settings the api function needs, read in one place (server-layer guide, rule 15).
// The Edge Runtime injects both: SUPABASE_DB_URL never reaches the browser.

export interface ApiEnv {
  readonly url: string;
  readonly dbUrl: string;
}

export type ReadEnv = (name: string) => string | undefined;

export function apiEnv(read: ReadEnv): ApiEnv | null {
  const url = read('SUPABASE_URL');
  const dbUrl = read('SUPABASE_DB_URL');
  return url && dbUrl ? { url: url.replace(/\/$/, ''), dbUrl } : null;
}
