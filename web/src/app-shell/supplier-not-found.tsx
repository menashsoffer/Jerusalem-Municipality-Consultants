import { Link } from 'react-router';
import controls from '../ui/control.module.css';
import { NotFoundScreen } from '../ui/not-found-screen.tsx';
import { BackAction } from './not-found-actions.tsx';

/** A supplier card that does not exist (router-spec-he.md 4.4). */
export function SupplierNotFound() {
  return (
    <NotFoundScreen
      title="הספק לא נמצא"
      text="ייתכן שהספק אוחד, הוסר או שהקישור ישן."
      actions={
        <>
          <Link to="/catalog" className={controls.button}>
            חיפוש הספק בקטלוג
          </Link>
          <BackAction />
        </>
      }
    />
  );
}
