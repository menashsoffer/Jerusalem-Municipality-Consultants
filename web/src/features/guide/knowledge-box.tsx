// The added knowledge of a step, drawn by its shape (issue #540): a numbered chain of who signs,
// the same with a switch between amounts, a checklist, or a yellow "good to know" card.
import { useId, useState, type ReactNode } from 'react';
import { Icon } from '../../ui/icon.tsx';
import { GuideIcon } from './guide-icon.tsx';
import type { Knowledge, Tier } from './model/knowledge.ts';
import styles from './knowledge.module.css';

const STEP_DELAY = 110;
const FIRST_DELAY = 200;
const delay = (at: number) => ({ animationDelay: `${String(FIRST_DELAY + at * STEP_DELAY)}ms` });

interface BoxProps {
  look: 'signers' | 'list' | 'tip';
  title: string;
  children: ReactNode;
}

const ICONS = { signers: 'pen', list: 'list', tip: 'bulb' } as const;

function Box({ look, title, children }: BoxProps) {
  return (
    <section className={styles.box} data-look={look}>
      {title && (
        <h2>
          <GuideIcon name={ICONS[look]} />
          {title}
        </h2>
      )}
      {children}
    </section>
  );
}

function Chain({ people, ordered = true }: { people: readonly string[]; ordered?: boolean }) {
  const List = ordered ? 'ol' : 'ul';
  return (
    <List className={styles.chain} aria-label="חותמים">
      {people.map((name, at) => (
        <li key={name} style={delay(at)}>
          <span className={styles.number} aria-hidden="true">
            {ordered ? at + 1 : <GuideIcon name="pen" />}
          </span>
          {name}
        </li>
      ))}
    </List>
  );
}

function Tiers({ tiers }: { tiers: readonly Tier[] }) {
  const [picked, setPicked] = useState(0);
  const group = useId();
  return (
    <Box look="signers" title="מי חותם, לפי הסכום">
      <div className={styles.tiers} role="radiogroup" aria-label="סכום">
        {tiers.map((tier, at) => (
          <label key={tier.label}>
            <input
              type="radio"
              name={group}
              checked={at === picked}
              onChange={() => {
                setPicked(at);
              }}
            />
            {tier.label}
          </label>
        ))}
      </div>
      <Chain key={picked} people={tiers[picked]?.people ?? []} />
    </Box>
  );
}

function Checklist({ items }: { items: readonly string[] }) {
  return (
    <ul className={styles.items}>
      {items.map((item, at) => (
        <li key={item} style={delay(at)}>
          <Icon name="check" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export function KnowledgeBox({ knowledge }: { knowledge: Knowledge | null }) {
  switch (knowledge?.kind) {
    case 'tiers':
      return <Tiers tiers={knowledge.tiers} />;
    case 'signers':
      return (
        <Box look="signers" title={knowledge.ordered ? 'מי חותם, לפי הסדר' : 'מי חותם'}>
          <Chain people={knowledge.people} ordered={knowledge.ordered} />
        </Box>
      );
    case 'list':
      return (
        <Box look="list" title={knowledge.title}>
          <Checklist items={knowledge.items} />
        </Box>
      );
    case 'text':
      return (
        <Box look="tip" title={knowledge.title}>
          <p>{knowledge.text}</p>
        </Box>
      );
    case undefined:
      return null;
  }
}
