import { Link } from 'react-router';
import { AssistantChat, AVATAR } from '../../features/assistant/assistant-chat.tsx';
import { Button, buttonClass } from '../../ui/button.tsx';
import { Icon } from '../../ui/icon.tsx';
import { useMyName } from '../account-name.ts';
import type { WaitingItem } from './model/overview.ts';
import { greeting } from './model/popular.ts';
import { setHomeView } from './model/home-view.ts';
import styles from './chat-home.module.css';

/** Items shown in the greeting; the rest are one line that asks מנש for the whole list. */
const URGENT = 3;

const QUICK = [
  'מה מחכה לי?',
  'צריך יועץ תנועה, מי במאגר?',
  'איזה הליך מתאים להתקשרות של 300,000 ש"ח?',
];

function Urgent({ items }: { items: readonly WaitingItem[] }) {
  if (items.length === 0) return <p className={styles.say}>אין כרגע משהו שמחכה לך.</p>;
  return (
    <ul className={styles.urgent}>
      {items.slice(0, URGENT).map((item) => (
        <li key={item.id} data-tone={item.tone}>
          <span>{item.title}</span>
          <Link to={item.to} state={item.linkState} className={styles.go}>
            {item.action}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Greeting({ items, ask }: { items: readonly WaitingItem[]; ask: (q: string) => void }) {
  const more = items.length - URGENT;
  return (
    <div className={styles.greeting}>
      <img className={styles.face} src={AVATAR} alt="" width={128} height={128} />
      <div className={styles.bubble}>
        {items.length > 0 ? <p className={styles.say}>מה שמחכה לך עכשיו:</p> : null}
        <Urgent items={items} />
        {more > 0 ? (
          <Button
            variant="plain"
            className={styles.quick}
            onClick={() => {
              ask('מה מחכה לי?');
            }}
          >
            {`יש עוד ${String(more)} דברים שמחכים לך. להציג?`}
          </Button>
        ) : null}
        <p className={styles.say}>אפשר לכתוב לי מה צריך, או להתחיל מאחת השאלות:</p>
        <div className={styles.quicks}>
          {QUICK.map((question) => (
            <Button
              key={question}
              variant="plain"
              className={styles.quick}
              onClick={() => {
                ask(question);
              }}
            >
              {question}
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * The administrator's home as a chat with מנש (Menash, 27.12.2026; chat-home-spec-he.md). The
 * navigation bar keeps every screen one click away, and "תצוגת עמודים" brings the pages home back.
 */
export function ChatHome({ items }: { items: readonly WaitingItem[] }) {
  const firstName = useMyName()?.first;
  return (
    <section className={styles.home} aria-labelledby="home-title">
      <div className={styles.top}>
        <h1 id="home-title" tabIndex={-1} data-volatile>
          {greeting(new Date(), firstName)}
        </h1>
        <div className={styles.actions}>
          <Link to="/guide" className={buttonClass('secondary')}>
            <Icon name="sheet" />
            לומדת התהליכים
          </Link>
          <Button
            variant="secondary"
            onClick={() => {
              setHomeView('pages');
            }}
          >
            תצוגת עמודים
          </Button>
        </div>
      </div>
      <AssistantChat starter={(ask) => <Greeting items={items} ask={ask} />} />
    </section>
  );
}
