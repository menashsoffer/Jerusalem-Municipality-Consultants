import { IconButton } from '../../../ui/icon-button.tsx';
import styles from './answers.module.css';

export interface Answer {
  /** Which answer the pill removes. */
  key: 'query' | 'category' | 'unit';
  text: string;
}

interface Props {
  answers: Answer[];
  remove: (key: Answer['key']) => void;
}

/** Every answer given so far, each as a pill with its own ✕; nothing when there is none. */
export function AnswerPills({ answers, remove }: Props) {
  if (!answers.length) return null;
  return (
    <ul aria-label="התשובות שנבחרו" className={styles.pills}>
      {answers.map((answer) => (
        <li key={answer.key} className={styles.pill}>
          <span>{answer.text}</span>
          <IconButton
            icon="close"
            size="small"
            className={styles.pillRemove}
            label={`הסרת התשובה ${answer.text}`}
            tip="הסרת התשובה"
            onClick={() => {
              remove(answer.key);
            }}
          />
        </li>
      ))}
    </ul>
  );
}
