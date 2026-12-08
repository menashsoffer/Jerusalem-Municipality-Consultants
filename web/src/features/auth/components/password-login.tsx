import { useActionState, useState } from 'react';
import { FormField } from '../../../ui/form-field.tsx';
import { Button } from '../../../ui/button.tsx';
import { passwordSignIn } from '../api/session.ts';
import styles from './auth.module.css';

/** Sign-in for a user whose password an admin set, for people without Google. */
export function PasswordLogin() {
  const [error, action, pending] = useActionState(passwordSignIn, '');
  return (
    <form action={action} aria-label="כניסה עם סיסמה">
      <FormField
        field={{ label: 'דוא״ל' }}
        input={{ type: 'email', name: 'email', required: true, autoComplete: 'username' }}
      />
      <FormField
        field={{ label: 'סיסמה', hint: 'הסיסמה שקיבלת ממנהל המערכת' }}
        input={{
          type: 'password',
          name: 'password',
          required: true,
          autoComplete: 'current-password',
        }}
      />
      <Button type="submit" pending={pending} pendingLabel="נכנס…" data-usage="login.password">
        כניסה
      </Button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

/** Folded away, since most users sign in with Google or a link; the form mounts when opened. */
export function PasswordLoginToggle() {
  const [open, setOpen] = useState(false);
  return (
    <details
      className={styles.password}
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
      }}
    >
      <summary>כניסה עם סיסמה (למי שקיבל סיסמה ממנהל)</summary>
      {open && <PasswordLogin />}
    </details>
  );
}
