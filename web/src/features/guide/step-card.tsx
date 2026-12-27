// One step in the full list of a guide process (issue #496): its text as in the Excel tool, who
// is responsible, its links, the popup text as an explanation, and where it continues.
import type { GuideIndex, GuideLink } from './api/guide.ts';
import type { FlowItem } from './model/flow.ts';
import { stepAnchor } from './model/links.ts';
import { Explanation, Marks, Party, StepLinks } from './step-details.tsx';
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
          <Party index={context.index} id={step.party_id} />
          <Marks step={step} />
        </p>
        <Explanation step={step} />
        <StepLinks links={context.links} index={context.index} />
        <Jumps item={item} names={context.names} />
      </div>
    </li>
  );
}
