import { getAdminSession, getKeeper } from '../../../data/rpc.ts';
import { z } from '../../../data/zod.ts';
import { sendLink, passwordGrant, BASE, clearCatalog, logout } from '../../../data/site.ts';
import {
  googleAuthorizeUrl,
  nextFromHash,
  parseGrant,
  rememberNext,
  sessionFrom,
  type BrowserContext,
} from '../../../data/session.ts';
const emailSchema = z.email().max(320);
export interface LoginResult {
  message: string;
  error: string;
}
export async function requestLink(_previous: LoginResult, form: FormData): Promise<LoginResult> {
  const value = form.get('email');
  const parsed = emailSchema.safeParse(typeof value === 'string' ? value.trim() : value);
  if (!parsed.success) return { message: '', error: 'יש להזין כתובת דוא״ל תקינה.' };
  try {
    rememberNext(window.localStorage, nextFromHash(window.location.hash));
    const redirect = window.location.origin + window.location.pathname;
    const response = await sendLink(parsed.data, redirect);
    if (!response.ok) throw new Error('request failed');
    return {
      message: 'קישור כניסה נשלח לדוא״ל. אם לא הגיע תוך כמה דקות, כדאי לבדוק בדואר הזבל.',
      error: '',
    };
  } catch {
    return { message: '', error: 'לא ניתן לשלוח קישור כעת. יש לנסות שוב.' };
  }
}
const passwordSchema = z.string().min(1).max(200);
export const WRONG_PASSWORD = 'הדוא״ל או הסיסמה שגויים.';

/** Signs in with a password, keeps the session and reloads so every screen sees it. */
export async function passwordSignIn(_previous: string, form: FormData): Promise<string> {
  const raw = form.get('email');
  const email = emailSchema.safeParse(typeof raw === 'string' ? raw.trim() : raw);
  const password = passwordSchema.safeParse(form.get('password'));
  if (!email.success || !password.success) return 'יש להזין דוא״ל וסיסמה.';
  try {
    const response = await passwordGrant(email.data, password.data);
    if (response.status === 400) return WRONG_PASSWORD;
    const grant = response.ok ? parseGrant(await response.json()) : null;
    if (!grant) throw new Error('sign-in failed');
    getKeeper().adopt(sessionFrom(grant));
    window.location.reload();
    return '';
  } catch {
    return 'לא ניתן להתחבר כעת. יש לנסות שוב.';
  }
}

export async function googleSignIn(ctx: BrowserContext): Promise<void> {
  rememberNext(ctx.storage, nextFromHash(ctx.location.hash));
  const url = new URL(ctx.location.href);
  const target = await googleAuthorizeUrl(ctx, BASE, url.origin + url.pathname);
  window.location.assign(target);
}
/** Ends the session here and on the server, so the saved refresh token stops working. */
export async function signOut(): Promise<void> {
  const token = getAdminSession()?.token;
  getKeeper().clear();
  await clearCatalog();
  // Signing out locally already happened; a failed server logout only leaves a token to expire.
  if (token) await logout(token).catch(() => undefined);
  window.location.assign(window.location.pathname);
}
