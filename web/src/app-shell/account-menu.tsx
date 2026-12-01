// The account card at the end of the top bar (navigation-spec-he.md 3.3 and 4): a circle with
// the first letter, the stored name (the address only when none is stored) and the main role.
// For staff the card links straight to the personal area, which has sign-out; the requests tab
// is already in the bar (Menash, 1.12.2026). The supplier area has no such page, so there the
// card opens a small panel with sign-out. Signed out, the card is a sign-in link.
import { Link } from 'react-router';
import { getAdminSession } from '../data/rpc.ts';
import { tokenEmail } from '../data/snapshot.ts';
import { useCatalogSnapshot } from '../data/react-catalog.ts';
import { Button } from '../ui/button.tsx';
import { Icon } from '../ui/icon.tsx';
import styles from './nav/nav.module.css';
import { accountLabel, useMyName, type AccountLabel } from './account-name.ts';
import { mainRole } from './screens.ts';

const MENU_ID = 'account-menu';

/**
 * `supplier` is the supplier area's card (spec 6): no staff links, and nothing while signed out,
 * since that area has its own sign-in screen.
 */
export function AccountMenu({ area = 'staff' }: { area?: 'staff' | 'supplier' }) {
  const access = useCatalogSnapshot()?.access;
  const token = getAdminSession()?.token;
  if (area === 'supplier') return token ? <SupplierCard token={token} /> : null;
  if (!access || !token) {
    return (
      <Link to="/auth" className={styles.account} aria-label="כניסה למערכת" title="כניסה למערכת">
        <span className={styles.circle}>
          <Icon name="person" />
        </span>
      </Link>
    );
  }
  return <StaffCard token={token} role={mainRole(access)} />;
}

function CardFace({ label, roleName }: { label: AccountLabel; roleName: string | null }) {
  return (
    <>
      <span className={styles.circle} aria-hidden="true">
        {label.initial ?? <Icon name="person" />}
      </span>
      <span className={styles.who}>
        <bdi className={styles.name} dir="auto">
          {label.full}
        </bdi>
        {roleName && <span className={styles.role}>{roleName}</span>}
      </span>
    </>
  );
}

function StaffCard({ token, role }: { token: string; role: string | null }) {
  const label = accountLabel(useMyName('profiles'), tokenEmail(token));
  return (
    <Link
      to="/auth"
      className={styles.account}
      aria-label={`${label.full}, האזור האישי`}
      title="האזור האישי"
    >
      <CardFace label={label} roleName={role} />
    </Link>
  );
}

function SupplierCard({ token }: { token: string }) {
  const email = tokenEmail(token);
  const label = accountLabel(useMyName('portal_people'), email);
  return (
    <>
      {/* A native popover: Escape and a click outside close it and return focus here. */}
      <Button
        variant="plain"
        className={styles.account}
        popoverTarget={MENU_ID}
        aria-haspopup="true"
      >
        <CardFace label={label} roleName={null} />
      </Button>
      <div id={MENU_ID} popover="auto" className={styles.menu}>
        <div className={styles.menuWho}>
          <bdi className={styles.name} dir="auto">
            {label.full}
          </bdi>
          {email && (
            <bdi className={styles.role} dir="ltr">
              {email}
            </bdi>
          )}
        </div>
        <form action={signOut}>
          <Button type="submit" variant="quiet" icon="logout" className={styles.menuRow}>
            יציאה מהמערכת
          </Button>
        </form>
      </div>
    </>
  );
}

/** Sign-out loads its module on use, so the form checks (zod) stay out of the first bundle. */
async function signOut(): Promise<void> {
  const session = await import('../features/auth/api/session.ts');
  await session.signOut();
}
