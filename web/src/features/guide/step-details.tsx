// What a guide step carries beside its text (issues #496, #504): who is responsible, the marks on
// what was not checked, the popup text, and its links. The walk and the full list both use it.
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../ui/icon.tsx';
import type { GuideIndex, GuideLink, GuideStep } from './api/guide.ts';
import { LINK_LABELS, processPath, safeUrl } from './model/links.ts';
import styles from './step-details.module.css';

export function Mark({ children }: { children: ReactNode }) {
  return <span className={styles.unverified}>{children}</span>;
}

export function Party({ index, id }: { index: GuideIndex; id: number | null }) {
  const party = index.parties.find((p) => p.id === id);
  if (!party) return null;
  return (
    <span className={styles.party}>
      <span className={styles.dot} style={{ background: party.color }} aria-hidden="true" />
      {party.name}
    </span>
  );
}

export function Marks({ step }: { step: GuideStep }) {
  return (
    <>
      {step.verification === 'unverified' && <Mark>לא אומת</Mark>}
      {step.has_amount && <Mark>סכום מ-2023, לא אומת</Mark>}
    </>
  );
}

export function Explanation({ step }: { step: GuideStep }) {
  if (!step.popup) return null;
  const signing = step.kind === 'signatures';
  return (
    <details open={signing} className={styles.explanation}>
      <summary>{signing ? 'סדר החותמים' : 'הסבר'}</summary>
      <p>{step.popup}</p>
    </details>
  );
}

function StepLink({ link, index }: { link: GuideLink; index: GuideIndex }) {
  if (link.kind === 'process' && link.process_id !== null) {
    const title = index.processes.find((p) => p.id === link.process_id)?.title ?? 'תהליך';
    return (
      <Link to={processPath(link.process_id)}>
        <Icon name="open" />
        ממשיכים בתהליך: {title}
      </Link>
    );
  }
  const url = safeUrl(link);
  const label = LINK_LABELS[link.kind] ?? 'קישור';
  if (!url) return <span>{label}: הכתובת שמורה במקור בצורה שגויה</span>;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer">
      <Icon name="sheet" />
      {label}
    </a>
  );
}

export function StepLinks({ links, index }: { links: readonly GuideLink[]; index: GuideIndex }) {
  if (links.length === 0) return null;
  return (
    <ul className={styles.links} aria-label="קישורים">
      {links.map((link, i) => (
        <li key={i}>
          <StepLink link={link} index={index} />
        </li>
      ))}
    </ul>
  );
}
