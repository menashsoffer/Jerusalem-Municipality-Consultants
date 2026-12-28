// Above the list: mark all, and once something is marked, approve or reject it (#517).
import { useEffect, useRef, useState } from 'react';
import { useRevalidator } from 'react-router';

import { errorText } from '../../../data/errors.ts';
import { Button } from '../../../ui/button.tsx';
import { ConfirmDialog } from '../../../ui/confirm-dialog.tsx';
import { Notice } from '../../../ui/notice.tsx';
import { BULK_MAX, decideTogether, type InboxItem } from '../api/inbox.ts';
import { consequence, question, summary, type Summary } from '../model/bulk.ts';
import { nameText, proposalText } from '../model/wording.ts';
import styles from './inbox.module.css';

/** The registry's record beside the proposal, so an approval sees what it relies on. */
const evidence = ({ registered, registrar_status }: InboxItem) =>
  [registered && `ברשם: ${registered}`, registrar_status].filter(Boolean).join(' · ');

function Chosen({ items }: { items: readonly InboxItem[] }) {
  return (
    <ul className={styles.chosen}>
      {items.map((item) => (
        <li key={item.id}>
          <strong>
            <bdi>{nameText(item)}</bdi>
          </strong>
          <span>
            <bdi>{proposalText(item)}</bdi>
          </span>
          {item.registered && (
            <span>
              <bdi>{evidence(item)}</bdi>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

interface DecideProps {
  accept: boolean;
  chosen: InboxItem[];
  onDone: (result: Summary) => void;
}

function Decide({ accept, chosen, onDone }: DecideProps) {
  const { revalidate } = useRevalidator();
  const id = accept ? 'inbox-accept' : 'inbox-reject';
  async function run() {
    let error = '';
    let result: Summary | null = null;
    try {
      result = summary(accept, await decideTogether(chosen, accept));
    } catch (cause) {
      error = errorText(cause);
    }
    // After a failure too: part of the list may have been decided before it.
    await revalidate();
    if (result) onDone(result);
    return error;
  }
  const label = accept ? 'אישור' : 'דחייה';
  const variant = accept ? 'primary' : 'danger';
  return (
    <>
      <Button
        variant={accept ? 'primary' : 'secondary'}
        icon={accept ? 'check' : 'close'}
        command={{ target: id, action: 'show-modal' }}
      >
        {label}
      </Button>
      <ConfirmDialog
        id={id}
        title={question(accept, chosen.length)}
        action={{ label, run, variant }}
      >
        <Chosen items={chosen} />
        <p>{consequence(accept, chosen)}</p>
      </ConfirmDialog>
    </>
  );
}

function Result({ result }: { result: Summary }) {
  const box = useRef<HTMLDivElement>(null);
  // The pressed button is gone with its rows, so the focus moves to what happened.
  useEffect(() => {
    const frame = requestAnimationFrame(() => box.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [result]);
  return (
    <div ref={box} tabIndex={-1} className={styles.result}>
      <Notice tone={result.tone} title={result.title}>
        {result.detail}
      </Notice>
    </div>
  );
}

interface Props {
  /** The rows on screen that may be decided together, and those of them that are marked. */
  rows: InboxItem[];
  chosen: InboxItem[];
  onChoose: (ids: readonly string[]) => void;
}

export function BulkBar({ rows, chosen, onChoose }: Props) {
  const [result, setResult] = useState<Summary | null>(null);
  const all = chosen.length === rows.length;
  const done = (next: Summary) => {
    onChoose([]);
    setResult(next);
  };
  return (
    <>
      {result && !chosen.length && <Result result={result} />}
      {rows.length > 0 && (
        <div className={styles.bar} role="group" aria-label="טיפול בכמה פריטים יחד">
          <label className={styles.all}>
            <input
              type="checkbox"
              checked={all}
              ref={(box) => {
                if (box) box.indeterminate = chosen.length > 0 && !all;
              }}
              onChange={() => {
                onChoose(all ? [] : rows.map((item) => item.id));
              }}
            />
            {chosen.length
              ? `${chosen.length.toLocaleString('he-IL')} סומנו`
              : `סימון הכל (${rows.length.toLocaleString('he-IL')})`}
          </label>
          {chosen.length > 0 && (
            <>
              <Decide accept chosen={chosen} onDone={done} />
              <Decide accept={false} chosen={chosen} onDone={done} />
            </>
          )}
          {chosen.length === BULK_MAX && (
            <span className={styles.limit}>עד {String(BULK_MAX)} בפעם אחת</span>
          )}
        </div>
      )}
    </>
  );
}
