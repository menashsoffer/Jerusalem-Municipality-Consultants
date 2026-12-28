import { dateLabel } from '../../../lib/dates.ts';
import { Icon, type IconName } from '../../../ui/icon.tsx';
import type { Registration, RegistrationState as State } from '../model/registration.ts';
import styles from './supplier-row.module.css';

const LOOK: Record<State, { icon: IconName | null; text: string; className: string | undefined }> =
  {
    valid: { icon: 'success', text: 'עד', className: styles.valid },
    expired: { icon: 'error', text: 'פג', className: styles.expired },
    future: { icon: 'clock', text: 'מ-', className: styles.future },
    closed: { icon: 'error', text: 'המאגר סגור', className: styles.expired },
    // Most suppliers have no date, so this one stays quiet: no icon and no colour.
    undated: { icon: null, text: 'אין תאריך תוקף', className: undefined },
  };

/** Whether the registration is in force, by icon, colour and words. */
export function RegistrationState({ registration }: { registration: Registration }) {
  const { state, date } = registration;
  const look = LOOK[state];
  return (
    <span className={`${styles.state ?? ''} ${look.className ?? ''}`}>
      {look.icon && <Icon name={look.icon} />}
      <span>
        {look.text}
        {date && state !== 'closed' && (
          <>
            {state !== 'future' && ' '}
            <bdi>{dateLabel(date)}</bdi>
          </>
        )}
      </span>
    </span>
  );
}
