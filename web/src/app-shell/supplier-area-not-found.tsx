import { Link } from 'react-router';
import controls from '../ui/control.module.css';
import { NotFoundScreen } from '../ui/not-found-screen.tsx';
import { BackAction } from './not-found-actions.tsx';

/** A wrong link inside the supplier area; the path is not shown. */
export function SupplierAreaNotFound() {
  return (
    <NotFoundScreen
      title="הדף לא נמצא"
      text="הדף שחיפשתם לא קיים באזור האישי. אולי הקישור ישן."
      actions={
        <>
          <Link to="/supplier-area" className={controls.button}>
            לאזור האישי
          </Link>
          <BackAction />
        </>
      }
    />
  );
}
