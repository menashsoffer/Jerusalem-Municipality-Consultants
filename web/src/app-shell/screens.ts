// Which admin screens each user may open (ui-building-blocks-spec-he.md 8.1). The path and roles
// of each card come from its route-table row, which the route middleware enforces and the roles
// mirror; the database enforces them again. An admin passes all.
import type { Access, Role } from '../data/access.ts';
import { permitted } from '../data/rpc.ts';
import { ROLE_LABELS } from '../features/auth/model/access-policy.ts';
import type { IconName } from '../ui/icon.tsx';
import { basePath, rowFor } from './route-match.ts';
import type { ScreenRoute } from './route-table.ts';
import { SCREEN_ROUTES } from './route-table.ts';

/** A card as written here: it names its route-table row by id. */
export interface AdminCard {
  id: string;
  title: string;
  description: string;
  group: 'work' | 'tools';
  /** The row's icon in the admin menu (navigation-spec-he.md 3.2). */
  icon: IconName;
  /** The overview/admin counter for this card, with its singular and plural wording. */
  waiting?: { key: OverviewKey; one: string; many: string };
}

/** A card with the path and roles of its row. */
export interface AdminScreen extends AdminCard {
  to: string;
  roles: readonly Role[];
}

export type OverviewKey =
  | 'users_pending'
  | 'identifiers_pending'
  | 'categories_pending'
  | 'thresholds_pending'
  | 'addresses_not_found'
  | 'supplier_links_pending';

/** Waiting work first, then tools. A new admin screen adds its card here. */
const CARDS: readonly AdminCard[] = [
  {
    id: 'users',
    title: 'משתמשים ותפקידים',
    description: 'מי נכנס לאתר ובאיזו הרשאה',
    group: 'work',
    icon: 'person',
    waiting: { key: 'users_pending', one: 'בקשה ממתינה אחת', many: 'בקשות ממתינות' },
  },
  {
    id: 'registries',
    title: 'אימות מאגרים',
    description: 'כל ספק מול מסמך המאגר',
    group: 'work',
    icon: 'verified',
  },
  {
    id: 'identifiers',
    title: 'מועמדי מזהה ספק',
    description: 'אישור ח.פ. שנמצא לספק',
    group: 'work',
    icon: 'shield',
    waiting: { key: 'identifiers_pending', one: 'מועמד ממתין אחד', many: 'מועמדים ממתינים' },
  },
  {
    id: 'categories',
    title: 'בקשות קטגוריה',
    description: 'אישור תחומים ששויכו לספקים',
    group: 'work',
    icon: 'check',
    waiting: { key: 'categories_pending', one: 'בקשה ממתינה אחת', many: 'בקשות ממתינות' },
  },
  {
    id: 'thresholds',
    title: 'אישור הסף החודשי',
    description: 'ספי ההתקשרות לפי מדד החודש',
    group: 'work',
    icon: 'calendar',
    waiting: { key: 'thresholds_pending', one: 'הצעה ממתינה אחת', many: 'הצעות ממתינות' },
  },
  {
    id: 'addresses',
    title: 'כתובות לבדיקה',
    description: 'כתובות שלא אותרו במפה',
    group: 'work',
    icon: 'pin',
    waiting: { key: 'addresses_not_found', one: 'כתובת אחת לבדיקה', many: 'כתובות לבדיקה' },
  },
  {
    id: 'supplier-links',
    title: 'שיוכים ומסמכים',
    description: 'ספקים שביקשו להיכנס, ומסמכים שהעלו',
    group: 'work',
    icon: 'mail',
    waiting: { key: 'supplier_links_pending', one: 'פריט אחד לבדיקה', many: 'פריטים לבדיקה' },
  },
  {
    id: 'supplier-new',
    title: 'הוספת ספק למאגר',
    description: 'רישום ספק חדש באחד המאגרים',
    group: 'tools',
    icon: 'personPlus',
  },
  {
    id: 'import',
    title: 'קליטת ספקים מאקסל',
    description: 'קובץ ספקים, בדיקה ואישור לפני קליטה',
    group: 'tools',
    icon: 'sheet',
  },
  {
    id: 'usage',
    title: 'שימוש באתר',
    description: 'כמה נכנסו, איפה לוחצים ואיפה עוזבים',
    group: 'tools',
    icon: 'info',
  },
  {
    id: 'errors',
    title: 'שגיאות באתר',
    description: 'איזו שגיאה ראו, איפה ולמה',
    group: 'tools',
    icon: 'error',
  },
  {
    id: 'load-control',
    title: 'בקרת טעינה',
    description: 'מה נטען מהמאגרים ומה חסר',
    group: 'tools',
    icon: 'refresh',
  },
];

/** Fills each card's path and roles from its row; throws when a card names no row. */
export function resolveCards(
  cards: readonly AdminCard[],
  rows: readonly ScreenRoute[],
): AdminScreen[] {
  return cards.map((card) => {
    const row = rows.find((r) => r.id === card.id);
    if (!row) throw new Error(`Admin card "${card.id}" has no route-table row`);
    return { ...card, to: basePath(row), roles: row.handle.roles ?? [] };
  });
}

export const ADMIN_SCREENS: readonly AdminScreen[] = resolveCards(CARDS, SCREEN_ROUTES);

/** The admin screens this user may open; none before access is known. */
export function allowedScreens(access: Access | null | undefined): AdminScreen[] {
  if (!access) return [];
  return ADMIN_SCREENS.filter((screen) => permitted(access, screen.roles));
}

/** "מנהל יחידה או מנהל מערכת": who a screen is for, to explain a refusal. */
export function audienceOf(pathname: string): string | null {
  const roles = rowFor(pathname, SCREEN_ROUTES)?.handle.roles;
  if (!roles) return null;
  const names = [...roles, 'admin' as const].map((role) => ROLE_LABELS[role]);
  return names.length > 1
    ? `${names.slice(0, -1).join(', ')} או ${names.at(-1) ?? ''}`
    : (names[0] ?? null);
}

/** The user's most senior role, for the account menu and refusals. */
export function mainRole(access: Access | null | undefined): string | null {
  if (access?.state !== 'active') return null;
  if (access.admin) return ROLE_LABELS.admin;
  const order: readonly Role[] = ['unit_manager', 'editor', 'auditor', 'viewer'];
  const role = order.find((r) => access.grants.some((g) => g.role === r));
  return role ? ROLE_LABELS[role] : null;
}

export const IDLE = 'אין ממתינים';

/** "2 בקשות ממתינות", "בקשה ממתינה אחת" or "אין ממתינים"; null when the count is unknown. */
export function waitingText(
  screen: AdminScreen,
  counts: Partial<Record<OverviewKey, number | undefined>>,
) {
  const waiting = screen.waiting;
  const count = waiting ? counts[waiting.key] : undefined;
  if (!waiting || count === undefined) return null;
  if (count === 0) return IDLE;
  return count === 1 ? waiting.one : `${count.toLocaleString('he-IL')} ${waiting.many}`;
}

type Counts = Partial<Record<OverviewKey, number | undefined>>;

/** Has work waiting: a known count above zero. */
export function busy(screen: AdminScreen, counts: Counts): boolean {
  const text = waitingText(screen, counts);
  return text !== null && text !== IDLE;
}

/** Screens with work waiting come first and stand out (UX review #513); each part keeps order. */
export function busyFirst(screens: readonly AdminScreen[], counts: Counts): AdminScreen[] {
  return [...screens.filter((s) => busy(s, counts)), ...screens.filter((s) => !busy(s, counts))];
}

/** The waiting count of each screen this user may open, and their sum for the tab badge. */
export function waitingTotal(
  screens: readonly AdminScreen[],
  counts: Partial<Record<OverviewKey, number | undefined>>,
): number {
  return screens.reduce((sum, s) => sum + (s.waiting ? (counts[s.waiting.key] ?? 0) : 0), 0);
}

/** A badge shows at most "99+", so a long queue does not widen the tab. */
export function badgeText(count: number): string {
  return count > 99 ? '99+' : count.toLocaleString('he-IL');
}
