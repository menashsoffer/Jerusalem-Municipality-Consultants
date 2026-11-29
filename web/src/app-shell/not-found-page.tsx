import { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { getAccess } from '../data/site.ts';
import { reportAction } from '../lib/usage-signal.ts';
import { Button } from '../ui/button.tsx';
import controls from '../ui/control.module.css';
import { NotFoundScreen } from '../ui/not-found-screen.tsx';

/** The general staff 404 (router-spec-he.md 4.4). The path is shown, never sent anywhere. */
export function NotFoundPage() {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  useEffect(() => {
    reportAction('not_found');
  }, []);
  const active = getAccess()?.state === 'active';
  const canGoBack = window.history.length > 1;
  return (
    <NotFoundScreen
      title="שגיאה 404"
      text="הדף לא נמצא. אולי הקישור ישן או שהכתובת לא נכונה."
      path={pathname + search}
      actions={
        <>
          <Link to="/catalog" className={controls.button}>
            לאיתור ספקים
          </Link>
          {active ? (
            <Link to="/" className={controls.button}>
              למסך הבית
            </Link>
          ) : null}
          {canGoBack ? (
            <Button
              variant="quiet"
              onClick={() => {
                void navigate(-1);
              }}
            >
              חזרה
            </Button>
          ) : null}
        </>
      }
    />
  );
}
