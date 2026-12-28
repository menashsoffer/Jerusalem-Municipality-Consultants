import { useActionState } from 'react';
import { Button } from '../../../ui/button.tsx';
import { FormField } from '../../../ui/form-field.tsx';
import { Notice } from '../../../ui/notice.tsx';
import { showSaved } from '../../../ui/saved-message.ts';
import { saveValidity, type RegistryDetail } from '../api/registries.ts';
import { dateInput } from '../model/review.ts';
import styles from './registries.module.css';

/** "בתוקף עד" from the call for proposals. Members without their own date inherit it. */
export function ValidityForm({ registry }: { registry: RegistryDetail }) {
  const [error, action, saving] = useActionState(async (_previous: string, form: FormData) => {
    const error = await saveValidity(registry.version_id, dateInput(form.get('valid_until')));
    if (!error) showSaved('התוקף נשמר.');
    return error;
  }, '');
  return (
    <form action={action} aria-label="תוקף המאגר" className={styles.validity}>
      <FormField
        field={{
          label: 'בתוקף עד',
          hint: 'לפי הקול הקורא. ספק בלי תאריך משלו מקבל את התאריך הזה. ריק: אין תאריך.',
        }}
        input={{
          name: 'valid_until',
          type: 'date',
          defaultValue: registry.valid_until ?? '',
          min: registry.valid_from ?? undefined,
        }}
      />
      <Button type="submit" pending={saving} pendingLabel="שומר…">
        שמירת התוקף
      </Button>
      {error && <Notice tone="error" title={error} />}
    </form>
  );
}
