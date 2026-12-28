import { useActionState } from 'react';
import { Link } from 'react-router';
import type { SupplierDetail } from '../../../data/supplier-detail.ts';
import { registryPath } from '../../../lib/paths.ts';
import { Button, buttonClass } from '../../../ui/button.tsx';
import { Icon } from '../../../ui/icon.tsx';
import { findNumber, type Found } from '../api/find-number.ts';
import type { Fix } from '../model/verdict.ts';
import styles from './verdict.module.css';

/** Who is looking, so nobody is offered an action the server would refuse. */
export interface FixRights {
  editor: boolean;
  admin: boolean;
  manages: (unitId: string | null) => boolean;
}
type Supplier = SupplierDetail['supplier'];

const TO_REGISTRY = {
  validity: { icon: 'calendar', label: 'קביעת תוקף' },
  document: { icon: 'sheet', label: 'בדיקה מול המסמך' },
} as const;

function foundText({ waiting, partial }: Found): string {
  if (waiting === 1) return 'נמצא מספר אחד אפשרי.';
  if (waiting > 1) return `נמצאו ${String(waiting)} מספרים אפשריים.`;
  return partial ? 'לא נמצא מספר, אבל לא כל הרשמים ענו.' : 'לא נמצא מספר בשם הזה ברשמים.';
}

function Result({ found, supplier, admin }: { found: Found; supplier: Supplier; admin: boolean }) {
  return (
    <>
      <p>{foundText(found)}</p>
      {found.waiting > 0 &&
        (admin ? (
          <Link to={`/identifiers?q=${encodeURIComponent(supplier.display_name)}`}>
            לבחירת המספר
          </Link>
        ) : (
          <p>מנהל מערכת יבחר את המספר הנכון.</p>
        ))}
    </>
  );
}

function FindNumber({ supplier, admin }: { supplier: Supplier; admin: boolean }) {
  const [found, search, searching] = useActionState<Found | null | undefined>(
    () => findNumber(supplier.id),
    undefined,
  );
  return (
    <form action={search} className={styles.fix}>
      {!found && (
        <Button
          type="submit"
          variant="quiet"
          icon="search"
          pending={searching}
          pendingLabel="מחפש…"
          data-usage="supplier.find-number"
        >
          חיפוש מספר ברשם
        </Button>
      )}
      <div role="status">
        {found && <Result found={found} supplier={supplier} admin={admin} />}
        {found === null && !searching && <p>החיפוש לא הצליח. אפשר לנסות שוב.</p>}
      </div>
    </form>
  );
}

/** One action beside a verdict row, for whoever may take it; nothing for anyone else. */
export function FixAction(props: { fix: Fix; supplier: Supplier; rights: FixRights }) {
  const { fix, supplier, rights } = props;
  if (fix.kind === 'find-number')
    return rights.editor ? <FindNumber supplier={supplier} admin={rights.admin} /> : null;
  if (!rights.manages(fix.unitId)) return null;
  const { icon, label } = TO_REGISTRY[fix.kind];
  return (
    <div className={styles.fix}>
      <Link className={buttonClass('quiet')} to={registryPath(fix.version)}>
        <Icon name={icon} />
        {label}
      </Link>
    </div>
  );
}
