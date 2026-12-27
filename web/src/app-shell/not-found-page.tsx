import { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { getAccess } from '../data/site.ts';
import { reportAction } from '../lib/usage-signal.ts';
import { Button, buttonClass } from '../ui/button.tsx';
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
          {/* One primary action (UX review #513): home when signed in, else the catalog. */}
          {active ? (
            <Link to="/" className={buttonClass('primary')}>
              למסך הבית
            </Link>
          ) : null}
          <Link to="/catalog" className={buttonClass(active ? 'secondary' : 'primary')}>
            לאיתור ספקים
          </Link>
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
