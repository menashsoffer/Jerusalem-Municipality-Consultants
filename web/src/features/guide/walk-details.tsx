// What a walk screen says about its step in a glance (issue #540): who is responsible, one line
// on what was not checked, and the links in a word or two. The full list keeps the long forms.
import { Link } from 'react-router';
import { Icon } from '../../ui/icon.tsx';
import type { GuideIndex, GuideLink, GuideStep } from './api/guide.ts';
import { GuideIcon, type GuideIconName } from './guide-icon.tsx';
import { processPath, safeUrl, shownLinks } from './model/links.ts';
import type { Option } from './model/walk.ts';
import styles from './walk-details.module.css';

/** The names of the Excel's legend, short enough for a glance, each with a sign of its own. */
const PARTIES: Readonly<Record<string, readonly [string, GuideIconName]>> = {
  'תהליך באחריות החשבות או מחלקת כספים באגף': ['החשבות', 'coins'],
  'תהליך באחריות האגף מזמין השירות/ טובין': ['האגף המזמין', 'home'],
  'תהליך משותף למספר גורמים': ['כמה גורמים יחד', 'people'],
  'השתתפוות גורמים חריגים (הסברה)': ['הסברה', 'people'],
  'גורם מחוץ לעירייה': ['גורם מחוץ לעירייה', 'outside'],
  נוהל: ['נוהל', 'page'],
  כללי: ['כללי', 'list'],
};

export function Who({ index, id }: { index: GuideIndex; id: number | null }) {
  const party = index.parties.find((p) => p.id === id);
  if (!party) return null;
  const [name, icon] = PARTIES[party.name] ?? [party.name, 'people'];
  return (
    <span className={styles.who}>
      <span className={styles.sign} style={{ borderColor: party.color }}>
        <GuideIcon name={icon} />
      </span>
      {name}
    </span>
  );
}

function doubtOf(steps: readonly GuideStep[], options: readonly Option[]): string | null {
  if (steps.some((step) => step.has_amount)) return 'הסכומים מ-2023, לא אומתו';
  const unsure =
    steps.some((step) => step.verification === 'unverified') || options.some((o) => !o.verified);
  return unsure ? 'לא אומת' : null;
}

interface DoubtProps {
  steps: readonly GuideStep[];
  options?: readonly Option[];
}

/** One line for everything on the screen that was not checked (Menash's rule, 27.12.2026). */
export function Doubt({ steps, options = [] }: DoubtProps) {
  const text = doubtOf(steps, options);
  if (!text) return null;
  return (
    <p className={styles.doubt}>
      <Icon name="warning" />
      {text}
    </p>
  );
}

interface LinksProps {
  step: GuideStep;
  links: readonly GuideLink[];
}

export function ShortLinks({ step, links }: LinksProps) {
  const own = links.filter((link) => link.step_id === step.id);
  const shown = shownLinks(own, step);
  const broken = own.some((link) => link.kind !== 'process' && !safeUrl(link));
  if (shown.length === 0 && !broken) return null;
  return (
    <ul className={styles.links} aria-label="קישורים">
      {shown.map((link) => (
        <li key={link.url}>
          <a href={link.url} target="_blank" rel="noopener noreferrer">
            <GuideIcon name={link.document ? 'page' : 'outside'} />
            <span>
              {link.label}
              {link.inside && <small> (רק ברשת העירייה)</small>}
            </span>
          </a>
        </li>
      ))}
      {broken && <li>הקישור שמור במקור בצורה שגויה</li>}
    </ul>
  );
}

/** A step in the middle of a process that also opens another one. */
export function OtherProcesses({ index, ids }: { index: GuideIndex; ids: readonly number[] }) {
  const processes = index.processes.filter((p) => ids.includes(p.id));
  if (processes.length === 0) return null;
  return (
    <ul className={styles.links} aria-label="תהליכים קשורים">
      {processes.map((process) => (
        <li key={process.id}>
          <Link to={processPath(process.id)}>
            <GuideIcon name="grid" />
            {process.title}
          </Link>
        </li>
      ))}
    </ul>
  );
}
