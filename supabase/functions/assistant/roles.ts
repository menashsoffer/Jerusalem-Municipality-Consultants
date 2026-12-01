import { roleLine } from '../_shared/assistant/role-line.ts';
import { rest } from '../_shared/http/rest.ts';
import type { Turn } from './turn.ts';

/** The caller's id from the token's `sub` claim; the database already verified the token. */
export function subject(token: string): string | null {
  try {
    const payload = (token.split('.')[1] ?? '').replaceAll('-', '+').replaceAll('_', '/');
    const claims = JSON.parse(atob(payload)) as { sub?: unknown };
    return typeof claims.sub === 'string' && claims.sub !== '' ? claims.sub : null;
  } catch {
    return null;
  }
}

/** The role line from the caller's active grants, read with their own token; null on any fault. */
export async function readRoleLine(turn: Turn): Promise<string | null> {
  const sub = subject(turn.token);
  if (sub === null) return null;
  const now = new Date().toISOString();
  const path =
    `role_grants?select=role&user_id=eq.${encodeURIComponent(sub)}&revoked_at=is.null` +
    `&or=(expires_at.is.null,expires_at.gt.${encodeURIComponent(now)})&order=role`;
  const call = { path, method: 'GET', as: { token: turn.token } } as const;
  const result = await rest(turn.env, call, turn.fetcher);
  if (result.status !== 200 || !Array.isArray(result.body)) return null;
  const roles: string[] = [];
  for (const row of result.body as unknown[]) {
    const role = (row as { role?: unknown } | null)?.role;
    if (typeof role !== 'string') return null;
    roles.push(role);
  }
  return roles.length === 0 ? null : roleLine(roles);
}
