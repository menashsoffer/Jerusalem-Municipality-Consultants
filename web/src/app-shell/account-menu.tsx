// The account card at the end of the top bar (navigation-spec-he.md 3.3 and 4): a circle with
// the first letter, the name and the main role. It opens a menu with the personal area, the
// user's requests and sign-out: a panel under the card on a computer, a sheet from the bottom on
// a phone. Signed out, the card is a sign-in link.
import { Link } from 'react-router';
import { getAdminSession } from '../data/rpc.ts';
import { tokenEmail } from '../data/snapshot.ts';
import { useCatalogSnapshot } from '../data/react-catalog.ts';
import { Button } from '../ui/button.tsx';
import { Icon } from '../ui/icon.tsx';
import styles from './nav/nav.module.css';
import { mainRole } from './screens.ts';

const MENU_ID = 'account-menu';

/**
 * `supplier` is the supplier area's card (spec 6): no staff links, and nothing while signed out,
 * since that area has its own sign-in screen.
 */
export function AccountMenu({ area = 'staff' }: { area?: 'staff' | 'supplier' }) {
  const access = useCatalogSnapshot()?.access;
  const token = getAdminSession()?.token;
  if (area === 'supplier') return token ? <AccountCard token={token} supplier /> : null;
  if (!access || !token) {
    return (
      <Link to="/auth" className={styles.account} aria-label="כניסה למערכת" title="כניסה למערכת">
        <span className={styles.circle}>
          <Icon name="person" />
        </span>
      </Link>
    );
  }
  return <AccountCard token={token} role={mainRole(access)} />;
}

interface CardProps {
  token: string;
  role?: string | null;
  supplier?: boolean;
}

function AccountCard({ token, role = null, supplier = false }: CardProps) {
  const email = tokenEmail(token);
  const name = email?.split('@')[0] ?? 'האזור האישי';
  return (
    <>
      {/* A native popover: Escape and a click outside close it and return focus here. */}
      <Button
        variant="plain"
        className={styles.account}
        popoverTarget={MENU_ID}
        aria-haspopup="true"
      >
        <span className={styles.circle} aria-hidden="true">
          {email?.[0]?.toUpperCase() ?? <Icon name="person" />}
        </span>
        <span className={styles.who}>
          <bdi className={styles.name} dir="auto">
            {name}
          </bdi>
          {role && <span className={styles.role}>{role}</span>}
        </span>
      </Button>
      <div id={MENU_ID} popover="auto" className={styles.menu}>
        <AccountDetails name={name} email={email} role={role} />
        {!supplier && <MenuLinks />}
        <form action={signOut}>
          <Button type="submit" variant="quiet" icon="logout" className={styles.menuRow}>
            יציאה מהמערכת
          </Button>
        </form>
      </div>
    </>
  );
}

function AccountDetails(props: { name: string; email: string | null; role: string | null }) {
  return (
    <div className={styles.menuWho}>
      <bdi className={styles.name} dir="auto">
        {props.name}
      </bdi>
      {props.email && (
        <bdi className={styles.role} dir="ltr">
          {props.email}
        </bdi>
      )}
      {props.role && <span className={styles.role}>{props.role}</span>}
    </div>
  );
}

/** Sign-out loads its module on use, so the form checks (zod) stay out of the first bundle. */
async function signOut(): Promise<void> {
  const session = await import('../features/auth/api/session.ts');
  await session.signOut();
}

/** Following a link leaves the menu open in a one-page site, so each link closes it. */
function MenuLinks() {
  const close = () => document.getElementById(MENU_ID)?.hidePopover();
  return (
    <nav aria-label="החשבון שלי" className={styles.menuLinks}>
      <Link to="/auth" className={styles.menuRow} onClick={close}>
        <Icon name="person" className={styles.icon} />
        האזור האישי
      </Link>
      <Link to="/engagement" className={styles.menuRow} onClick={close}>
        <Icon name="sheet" className={styles.icon} />
        הבקשות שלי
      </Link>
    </nav>
  );
}
