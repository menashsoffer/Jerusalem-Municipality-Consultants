import { useNavigate } from 'react-router';
import { Button } from '../ui/button.tsx';

/** "חזרה": shown only when there is a previous page to return to. */
export function BackAction() {
  const navigate = useNavigate();
  if (window.history.length <= 1) return null;
  return (
    <Button
      variant="quiet"
      onClick={() => {
        void navigate(-1);
      }}
    >
      חזרה
    </Button>
  );
}
