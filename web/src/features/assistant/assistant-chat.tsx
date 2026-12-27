import {
  lazy,
  Suspense,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { IconButton } from '../../ui/icon-button.tsx';
import { ask, MAX_QUESTION_LENGTH } from './api/ask.ts';
import { AnswerView } from './answer-view.tsx';
import { useConversation, type Line } from './conversation.tsx';
import styles from './assistant.module.css';

export const AVATAR = 'brand/menash-avatar.webp';

// Loaded with the first proposed action: the first screen does not need it.
const ProposalCard = lazy(async () => ({
  default: (await import('./proposal-card.tsx')).ProposalCard,
}));

type FollowUp = (question: string) => void;

function LineView({ line, onFollowUp }: { line: Line; onFollowUp?: FollowUp | undefined }) {
  if (line.from === 'user') {
    return <li className={[styles.bubble, styles.user].join(' ')}>{line.reply.text}</li>;
  }
  const bubble = [styles.bubble, styles.bot, line.reply.ok ? '' : styles.refused].join(' ');
  return (
    <li className={styles.botLine}>
      <img className={styles.face} src={AVATAR} alt="" width={128} height={128} />
      {line.reply.ok ? (
        <>
          <AnswerView className={bubble} text={line.reply.text} onFollowUp={onFollowUp} />
          <Suspense>
            {line.reply.proposals?.map((proposal, n) => (
              <ProposalCard key={n} proposal={proposal} />
            ))}
          </Suspense>
        </>
      ) : (
        <div className={bubble}>{line.reply.text}</div>
      )}
    </li>
  );
}

/** The conversation; only the newest answer's follow-up questions can be asked. */
function ConversationLog({
  lines,
  onFollowUp,
}: {
  lines: Line[];
  onFollowUp: FollowUp | undefined;
}) {
  const log = useRef<HTMLOListElement>(null);
  // Only the conversation scrolls, never the page around it (scrollIntoView moved both): a new
  // line is shown from its first word, so a long answer is read from the top.
  useEffect(() => {
    const list = log.current;
    const newest = list?.lastElementChild;
    if (list && newest instanceof HTMLElement) list.scrollTop = newest.offsetTop;
  }, [lines]);
  return (
    <ol ref={log} className={styles.log} role="log" aria-label="השיחה עם מנש">
      {lines.map((line, index) => (
        <LineView
          key={line.id}
          line={line}
          onFollowUp={index === lines.length - 1 ? onFollowUp : undefined}
        />
      ))}
    </ol>
  );
}

/** The question box, with the send arrow inside it as in a messaging app (Menash, 27.12.2026). */
function QuestionBox({ waiting, onAsk }: { waiting: boolean; onAsk: FollowUp }) {
  const inputId = useId();
  const [question, setQuestion] = useState('');
  function submit(event: SyntheticEvent): void {
    event.preventDefault();
    const text = question.trim();
    if (!text || waiting) return;
    setQuestion('');
    onAsk(text);
  }
  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>): void {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) submit(event);
  }
  return (
    <form className={styles.form} onSubmit={submit}>
      <label htmlFor={inputId} className={styles.label}>
        השאלה שלך
      </label>
      <textarea
        id={inputId}
        className={styles.question}
        value={question}
        maxLength={MAX_QUESTION_LENGTH}
        placeholder="כתבו מה צריך…"
        rows={2}
        onChange={(event) => {
          setQuestion(event.target.value);
        }}
        onKeyDown={keyDown}
      />
      <div className={styles.send}>
        <IconButton
          type="submit"
          icon="send"
          label="שליחה"
          pending={waiting}
          pendingLabel="שולח…"
        />
      </div>
    </form>
  );
}

interface ChatProps {
  asker?: typeof ask;
  /** Shown while the conversation is empty; its argument sends a question as if typed. */
  starter?: ((onAsk: FollowUp) => ReactNode) | undefined;
  className?: string | undefined;
}

/** The chat: the conversation so far, then the question box. */
export function AssistantChat({ asker = ask, starter, className = '' }: ChatProps) {
  const { lines, waiting, send } = useConversation(asker);
  const onAsk: FollowUp = (text) => {
    if (!waiting) void send(text);
  };
  return (
    <div className={[styles.chat, className].join(' ')}>
      {lines.length === 0 && starter ? (
        <div className={styles.starter}>{starter(onAsk)}</div>
      ) : (
        <ConversationLog lines={lines} onFollowUp={waiting ? undefined : onAsk} />
      )}
      <p className={styles.thinking} role="status">
        {waiting ? 'מנש חושב…' : ''}
      </p>
      <QuestionBox waiting={waiting} onAsk={onAsk} />
    </div>
  );
}
