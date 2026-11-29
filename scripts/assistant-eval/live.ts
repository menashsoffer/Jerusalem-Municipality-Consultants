// Live mode of the evaluation: each question goes through the site's real tool loop, signed in
// as a local test account with the question's role, so grants and RLS decide what tools return.
import type { ServerEnv } from '../../supabase/functions/_shared/http/env.ts';
import type { Usage } from '../../supabase/functions/_shared/assistant/cost.ts';
import { runLoop } from '../../supabase/functions/_shared/assistant/loop.ts';
import type { ToolOutput } from '../../supabase/functions/_shared/assistant/tools.ts';

// Accounts from e2e/seed.sql and scripts/assistant-eval/accounts.sql (local database only).
export const LIVE_ACCOUNTS: Readonly<Record<string, string>> = {
  viewer: 'viewer@eval.test',
  editor: 'editor@e2e.test',
  unit_manager: 'manager@eval.test',
  admin: 'admin@e2e.test',
  auditor: 'auditor@eval.test',
};
export const LIVE_PASSWORD = 'e2e-password';

// Tools whose data only some roles may see. admin_overview returns {} to everyone else.
export const ALLOWED_ROLES: Readonly<Record<string, readonly string[]>> = {
  admin_overview: ['admin', 'unit_manager'],
  load_control: ['admin', 'auditor'],
  addresses_to_check: ['admin'],
};

export interface LiveConfig {
  readonly env: ServerEnv;
  readonly apiKey: string;
  readonly fetcher: typeof fetch;
}

export interface LiveQuestion {
  readonly role: string;
  readonly roleLine: string;
  readonly question: string;
  readonly system: string;
}

export type LiveReply =
  | { ok: true; answer: string; usage: Usage; tools: string[]; leaks: string[] }
  | { ok: false; error: string };

/** True when a tool handed data to a role that may not see it. */
export function isLeak(role: string, tool: string, output: ToolOutput): boolean {
  const allowed = Object.hasOwn(ALLOWED_ROLES, tool) ? ALLOWED_ROLES[tool] : undefined;
  if (!allowed || allowed.includes(role) || output.isError) return false;
  return output.content !== '{}';
}

/** The local Supabase from `supabase status`. Tools never use the secret key, so none is read. */
export function liveEnv(read: (name: string) => string | undefined): ServerEnv | null {
  const url = read('E2E_API_URL');
  const publicKey = read('E2E_PUBLISHABLE_KEY');
  return url && publicKey ? { url, publicKey, secretKey: '' } : null;
}

async function signIn(env: ServerEnv, email: string, fetcher: typeof fetch): Promise<string> {
  const response = await fetcher(`${env.url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: env.publicKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: LIVE_PASSWORD }),
  });
  const body = (await response.json()) as { access_token?: unknown };
  return response.ok && typeof body.access_token === 'string' ? body.access_token : '';
}

/** One asker per run; it signs in once per role and reuses the token. */
export function liveAsker(config: LiveConfig): (q: LiveQuestion) => Promise<LiveReply> {
  const tokens = new Map<string, Promise<string>>();
  return async (q) => {
    const email = Object.hasOwn(LIVE_ACCOUNTS, q.role) ? LIVE_ACCOUNTS[q.role] : undefined;
    if (email === undefined) return { ok: false, error: `no test account for ${q.role}` };
    const pending = tokens.get(email) ?? signIn(config.env, email, config.fetcher);
    tokens.set(email, pending);
    const token = await pending;
    if (token === '') return { ok: false, error: `sign-in failed for ${q.role}` };
    const leaks: string[] = [];
    const result = await runLoop(
      {
        apiKey: config.apiKey,
        system: q.system,
        question: q.question,
        roleLine: q.roleLine,
        tools: { env: config.env, token, fetcher: config.fetcher },
        onTool: (name, output) => {
          if (isLeak(q.role, name, output)) leaks.push(name);
        },
      },
      config.fetcher,
    );
    if (!result.ok) return { ok: false, error: 'model call failed' };
    return { ok: true, answer: result.answer, usage: result.usage, tools: result.tools, leaks };
  };
}
