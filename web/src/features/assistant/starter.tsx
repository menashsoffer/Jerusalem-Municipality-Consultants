import { Button } from '../../ui/button.tsx';
import { AVATAR } from './assistant-chat.tsx';
import styles from './assistant.module.css';

/** Questions to start from, the same kinds the chat home offers (chat-home.tsx). */
export const STARTER_QUESTIONS = [
  'מה מחכה לי?',
  'צריך יועץ תנועה, מי במאגר?',
  'איזה הליך מתאים להתקשרות של 300,000 ש"ח?',
] as const;

/**
 * מנש's first line in the side panel and the phone dialog, so they never open empty
 * (UX review #513). A question button sends it as if typed.
 */
export function Starter({ ask }: { ask: (question: string) => void }) {
  return (
    <div className={styles.botLine}>
      <img className={styles.face} src={AVATAR} alt="" width={128} height={128} />
      <div className={[styles.bubble, styles.bot].join(' ')}>
        <p className={styles.para}>שלום, אני מנש. אפשר לכתוב לי מה צריך, או להתחיל מאחת השאלות:</p>
      </div>
      <div className={styles.followUps}>
        {STARTER_QUESTIONS.map((question) => (
          <Button
            key={question}
            variant="plain"
            className={styles.followUp}
            onClick={() => {
              ask(question);
            }}
          >
            {question}
          </Button>
        ))}
      </div>
    </div>
  );
}
