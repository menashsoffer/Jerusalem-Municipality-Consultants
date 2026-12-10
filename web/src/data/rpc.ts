// The mini build keeps the first screen small; lazy screens use the full build.
import * as z from 'zod/mini';
import type { ZodType } from 'zod';
z.config({ jitless: true });
import type { PublicSchema } from '../database.types.ts';
import type { Session } from './session.ts';
import { data, loadSnapshot, refreshGrant } from './site.ts';
import { SessionKeeper } from './auth-session.ts';
import { MemoryStorage } from './memory-storage.ts';
import type { Access, Role } from './access.ts';
import { DataError } from './client.ts';

const accessSchema = z.object({
  state: z.enum(['active', 'pending', 'rejected', 'blocked', 'unregistered']),
  member: z.boolean(),
  admin: z.boolean(),
  editor: z.boolean(),
  manager: z.boolean(),
  grants: z.array(
    z.object({
      role: z.enum(['viewer', 'editor', 'unit_manager', 'admin', 'auditor']),
      unitId: z.nullable(z.string()),
    }),
  ),
});
let keeper = new SessionKeeper({ storage: new MemoryStorage(), refresh: refreshGrant });
let bootMessage = '';
/** The browser entry installs a keeper backed by localStorage before the router starts. */
export function installKeeper(value: SessionKeeper): void {
  keeper = value;
}
export function getKeeper(): SessionKeeper {
  return keeper;
}
export function setAdminSession(value: Session | null, message = ''): void {
  keeper.adopt(value);
  bootMessage = message;
}
export function getAdminSession(): Session | null {
  return keeper.current();
}
export function getBootMessage(): string {
  return bootMessage;
}
/** The current access token, without renewing it; loaders that cannot wait use this. */
export function sessionToken(): string {
  const session = keeper.current();
  if (!session || session.exp <= Date.now()) throw new DataError(401);
  return session.token;
}
/** An access token with time left, renewed first when it is about to expire. */
export async function freshToken(): Promise<string> {
  const session = await keeper.fresh();
  if (!session) throw new DataError(401);
  return session.token;
}
/** After a 401: a renewed token, or null once the session cannot be renewed. */
export async function recoverSession(failedToken: string): Promise<string | null> {
  const session = await keeper.recover(failedToken);
  return session?.token ?? null;
}
export interface Identity {
  userId: string;
  access: Access;
}
/** Runs a request with a fresh token, and once more with a renewed token after a 401. */
export async function authorized<T>(request: (token: string) => Promise<T>): Promise<T> {
  const token = await freshToken();
  try {
    return await request(token);
  } catch (error) {
    if (!(error instanceof DataError && error.status === 401)) throw error;
    const renewed = await recoverSession(token);
    if (!renewed) throw error;
    return request(renewed);
  }
}
/** All roles come from the existing server access loader, never from JWT app_metadata. */
let pendingIdentity: Promise<Identity> | null = null;
// Checks that start together share one load; a second would fail the first (error-details 7).
export function identity(): Promise<Identity> {
  return (pendingIdentity ??= loadIdentity().finally(() => (pendingIdentity = null)));
}
async function loadIdentity(): Promise<Identity> {
  const state = await authorized((token) => loadSnapshot(token));
  return { userId: state.userId, access: accessSchema.parse(state.access) };
}
export function permitted(access: Access, roles: readonly Role[]): boolean {
  return (
    access.state === 'active' && (access.admin || access.grants.some((g) => roles.includes(g.role)))
  );
}
export async function requireRoles(roles: readonly Role[]): Promise<Identity> {
  const who = await identity();
  if (!permitted(who.access, roles)) throw new DataError(403);
  return who;
}
/** A signed-in person's own access request (RLS policy profiles_signup). */
export async function insertProfile(row: PublicSchema['profiles']['Insert']): Promise<void> {
  await authorized((token) => data(token).insert('profiles', row));
}
export async function rows<T>(
  table: keyof PublicSchema,
  filters: Record<string, string>,
  schema: ZodType<T>,
): Promise<T> {
  return schema.parse(await authorized((token) => data(token).list(table, filters)));
}
type PortalPerson = PublicSchema['portal_people']['Insert'];
/** The signed-in person's own supplier-side details (RLS portal_people_*_own). */
export async function savePortalPerson(row: PortalPerson, exists: boolean): Promise<void> {
  const { user_id: userId, ...details } = row;
  await authorized((token) =>
    exists
      ? data(token).update('portal_people', { user_id: `eq.${userId}` }, details)
      : data(token).insert('portal_people', row),
  );
}
