import { useEffect, useId, useRef, useState, type KeyboardEvent, type SyntheticEvent } from 'react';
import { Button } from '../../ui/button.tsx';
import { Dialog } from '../../ui/dialog.tsx';
import { useCatalogSnapshot } from '../../data/react-catalog.ts';
import { ask, MAX_QUESTION_LENGTH, type Reply } from './api/ask.ts';
import { answerParts } from './model/answer-parts.ts';
import styles from './assistant.module.css';

const DIALOG_ID = 'assistant-chat';
const AVATAR = 'brand/menash-avatar.webp';

interface Line {
  id: number;
  from: 'user' | 'bot';
  reply: Reply;
}

/** The answer as text, with in-site links clickable; nothing in it is read as HTML. */
function AnswerText({ text }: { text: string }) {
  return answerParts(text).map((part, index) =>
    part.kind === 'link' ? (
      <a key={index} href={part.href} dir="ltr">
        {part.href}
      </a>
    ) : (
      part.text
    ),
  );
}

function LineView({ line }: { line: Line }) {
  const refused = line.from === 'bot' && !line.reply.ok;
  const look = line.from === 'user' ? styles.user : styles.bot;
  const classes = [styles.bubble, look, refused ? styles.refused : ''].join(' ');
  return (
    <li className={classes}>
      {line.from === 'bot' ? <AnswerText text={line.reply.text} /> : line.reply.text}
    </li>
  );
}

function useConversation(asker: typeof ask) {
  const [lines, setLines] = useState<Line[]>([]);
  const [waiting, setWaiting] = useState(false);
  const next = useRef(0);
  async function send(question: string): Promise<void> {
    const id = next.current;
    next.current += 2;
    setLines((all) => [...all, { id, from: 'user', reply: { ok: true, text: question } }]);
    setWaiting(true);
    const reply = await asker(question);
    setLines((all) => [...all, { id: id + 1, from: 'bot', reply }]);
    setWaiting(false);
  }
  return { lines, waiting, send };
}

/** The chat inside the dialog: the conversation so far, then the question box. */
export function AssistantChat({ asker = ask }: { asker?: typeof ask }) {
  const inputId = useId();
  const [question, setQuestion] = useState('');
  const { lines, waiting, send } = useConversation(asker);
  const log = useRef<HTMLOListElement>(null);
  // The dialog keeps its size and only the conversation scrolls: a new line is shown from its
  // first word, so a long answer is read from the top.
  useEffect(() => {
    const newest = log.current?.lastElementChild;
    newest?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [lines]);
  function submit(event?: SyntheticEvent): void {
    event?.preventDefault();
    const text = question.trim();
    if (!text || waiting) return;
    setQuestion('');
    void send(text);
  }
  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>): void {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) submit(event);
  }
  return (
    <div className={styles.chat}>
      <ol ref={log} className={styles.log} role="log" aria-label="השיחה עם מנש">
        {lines.map((line) => (
          <LineView key={line.id} line={line} />
        ))}
      </ol>
      <p className={styles.thinking} role="status">
        {waiting ? 'מנש חושב…' : ''}
      </p>
      <form className={styles.form} onSubmit={submit}>
        <label htmlFor={inputId}>השאלה שלך</label>
        <textarea
          id={inputId}
          className={styles.question}
          value={question}
          maxLength={MAX_QUESTION_LENGTH}
          onChange={(event) => {
            setQuestion(event.target.value);
          }}
          onKeyDown={keyDown}
        />
        <Button type="submit" pending={waiting} pendingLabel="שולח…">
          שליחה
        </Button>
      </form>
    </div>
  );
}

/** The floating "מנש" button and its chat. Stage 1: administrators only (spec, decision 3). */
export function AssistantLauncher({ asker = ask }: { asker?: typeof ask }) {
  const access = useCatalogSnapshot()?.access;
  if (access?.state !== 'active' || !access.admin) return null;
  return (
    <>
      <Button
        variant="plain"
        className={styles.launcher}
        command={{ target: DIALOG_ID, action: 'show-modal' }}
        aria-label="שיחה עם מנש, העוזר של האתר"
      >
        <span className={styles.ring}>
          <img className={styles.avatar} src={AVATAR} alt="" width={128} height={128} />
        </span>
        <span aria-hidden="true">מנש</span>
      </Button>
      <Dialog id={DIALOG_ID} title="מנש, העוזר של האתר">
        <AssistantChat asker={asker} />
      </Dialog>
    </>
  );
}
