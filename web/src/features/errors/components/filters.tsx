// The period and "needs attention" in the address, so a view can be reloaded or shared.
// A change applies at once, with no "show" button (UX review #513).
import { Form, useSubmit } from 'react-router';
import { SelectField } from '../../../ui/select-field.tsx';
import { PERIODS, type ErrorView } from '../model/period.ts';
import styles from './errors.module.css';

export function Filters({ view }: { view: ErrorView }) {
  const submit = useSubmit();
  return (
    <Form
      method="get"
      className={styles.filters}
      onChange={(event) => {
        void submit(event.currentTarget, { replace: true });
      }}
      aria-label="תקופה וסינון"
    >
      <SelectField
        field={{ label: 'תקופה' }}
        select={{
          name: 'days',
          defaultValue: view.period.key,
          children: PERIODS.map((period) => (
            <option key={period.key} value={period.key}>
              {period.label}
            </option>
          )),
        }}
      />
      <label className={styles.check}>
        <input type="checkbox" name="urgent" value="1" defaultChecked={view.urgentOnly} />
        רק מה שדורש טיפול
      </label>
    </Form>
  );
}
