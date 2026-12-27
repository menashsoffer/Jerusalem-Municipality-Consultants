// One step of a guide process (issue #496): its text as in the Excel tool, who is responsible,
// its links, the popup text as an explanation, and a mark on what was not checked.
import { Link } from 'react-router';
import type { GuideIndex, GuideLink } from './api/guide.ts';
import type { FlowItem } from './model/flow.ts';
import { LINK_LABELS, processPath, safeUrl, stepAnchor } from './model/links.ts';
import styles from './guide.module.css';

const KINDS: Readonly<Record<string, string>> = {
  signatures: 'סבב חתימות',
  amount_tier: 'מדרגת סכום',
  reference: 'מסמך ייחוס',
  entry: 'נקודת כניסה',
  end: 'סוף המסלול',
  note: 'הסבר',
};

export interface StepContext {
  readonly index: GuideIndex;
  readonly links: readonly GuideLink[];
  readonly names: ReadonlyMap<number, string>;
}

function StepLink({ link, index }: { link: GuideLink; index: GuideIndex }) {
  if (link.kind === 'process' && link.process_id !== null) {
    const title = index.processes.find((p) => p.id === link.process_id)?.title ?? 'תהליך';
    return <Link to={processPath(link.process_id)}>ממשיכים בתהליך: {title}</Link>;
  }
  const url = safeUrl(link);
  const label = LINK_LABELS[link.kind] ?? 'קישור';
  if (!url) return <span>{label}: הכתובת שמורה במקור בצורה שגויה</span>;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer">
      {label}
    </a>
  );
}

function Marks({ item }: { item: FlowItem }) {
  const { step } = item;
  return (
    <>
      {step.verification === 'unverified' && <span className={styles.unverified}>לא אומת</span>}
      {step.has_amount && <span className={styles.unverified}>סכום מ-2023, לא אומת</span>}
    </>
  );
}

function Jumps({ item, names }: { item: FlowItem; names: ReadonlyMap<number, string> }) {
  if (item.jumps.length === 0) return null;
  return (
    <p className={styles.jumps}>
      ממשיכים אל:{' '}
      {item.jumps.map((move, i) => (
        <span key={move.to}>
          {i > 0 && ' | '}
          <a href={`#${stepAnchor(move.to)}`}>{names.get(move.to) ?? 'השלב הבא'}</a>
          {!move.verified && ' (החיבור לא אומת)'}
        </span>
      ))}
    </p>
  );
}

export function StepCard({ item, context }: { item: FlowItem; context: StepContext }) {
  const { step } = item;
  const party = context.index.parties.find((p) => p.id === step.party_id);
  const kind = KINDS[step.kind];
  if (step.kind === 'title') {
    return <h2 id={stepAnchor(step.id)}>{step.body}</h2>;
  }
  return (
    <li id={stepAnchor(step.id)} className={styles.step} data-kind={step.kind}>
      {item.number !== null && <span className={styles.number}>{item.number}</span>}
      <div>
        {kind && <span className={styles.kind}>{kind}</span>}
        <p className={styles.body}>{step.body}</p>
        <p className={styles.meta}>
          {party && (
            <span className={styles.party}>
              <span className={styles.dot} style={{ background: party.color }} aria-hidden="true" />
              {party.name}
            </span>
          )}
          <Marks item={item} />
        </p>
        {step.popup && (
          <details open={step.kind === 'signatures'}>
            <summary>{step.kind === 'signatures' ? 'סדר החותמים' : 'הסבר'}</summary>
            <p className={styles.popup}>{step.popup}</p>
          </details>
        )}
        {context.links.length > 0 && (
          <ul className={styles.links} aria-label="קישורים">
            {context.links.map((link, i) => (
              <li key={i}>
                <StepLink link={link} index={context.index} />
              </li>
            ))}
          </ul>
        )}
        <Jumps item={item} names={context.names} />
      </div>
    </li>
  );
}
