// The pieces of a walk screen (issues #504, #540): the option cards, the way on, the line with a
// part for every step, and what stands beside the chart.
import { Link, type To } from 'react-router';
import { buttonClass } from '../../ui/button.tsx';
import { Icon } from '../../ui/icon.tsx';
import type { GuideIndex, GuideProcess, GuideStep } from './api/guide.ts';
import { Scene } from './art/scene.tsx';
import { GuideIcon } from './guide-icon.tsx';
import { KnowledgeBox } from './knowledge-box.tsx';
import { knowledgeOf, stepText } from './model/knowledge.ts';
import type { Ahead } from './model/progress.ts';
import { asksAmount, optionScene } from './model/scenes.ts';
import { pathTo, type Option, type Walk } from './model/walk.ts';
import { GOING_BACK } from './use-walk-motion.ts';
import { Doubt, ShortLinks, Who } from './walk-details.tsx';
import styles from './walk.module.css';

export interface WalkState {
  readonly index: GuideIndex;
  readonly process: GuideProcess;
  readonly walk: Walk;
  readonly path: readonly number[];
}

export const walkSearch = (path: readonly number[]) =>
  path.length > 0 ? `?path=${path.join('.')}` : '';

/** The finish of a process whose chart simply stops, without a closing shape. */
export const DONE = 'done';
export const doneSearch = (path: readonly number[]) => `${walkSearch(path)}&${DONE}=1`;

const FIRST_CARD_DELAY = 120;
const NEXT_CARD_DELAY = 70;
/** Cards come in one after the other. */
export const cardDelay = (at: number) => ({
  animationDelay: `${String(FIRST_CARD_DELAY + at * NEXT_CARD_DELAY)}ms`,
});

export function BackLink({ to }: { to: To }) {
  return (
    <Link to={to} state={GOING_BACK} className={styles.back} aria-label="חזרה">
      <Icon name="back" />
    </Link>
  );
}

interface OptionsProps {
  state: WalkState;
  options: readonly Option[];
}

function OptionText({ state, step, who }: { state: WalkState; step: GuideStep; who: boolean }) {
  const { head, more, list } = stepText(step.body);
  const items = list?.kind === 'list' ? list.items.join(', ') : '';
  return (
    <span className={styles.optionText}>
      <strong>{head}</strong>
      {(more || items) && <small>{more || items}</small>}
      {who && <Who index={state.index} id={step.party_id} />}
    </span>
  );
}

function OptionCards({ state, options }: OptionsProps) {
  const steps = options.map((option) => option.step);
  // Who is responsible tells the options apart only when it is not the same for all of them.
  const mixed = new Set(steps.map((step) => step.party_id)).size > 1;
  return (
    <ul className={styles.options} aria-label="אפשרויות" data-many={options.length > 4}>
      {options.map((option, at) => (
        <li key={option.to} style={cardDelay(at)}>
          <Link
            to={{ search: walkSearch(pathTo(state.walk, state.path, option)) }}
            className={styles.option}
          >
            <Scene name={optionScene(steps, at)} className={styles.picture} />
            <OptionText state={state} step={option.step} who={mixed} />
            <Icon name="open" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function Options({ state, options }: OptionsProps) {
  const amount = asksAmount(options.map((option) => option.step));
  const opening = state.path.length === 0;
  return (
    <>
      {!opening && <h2>{amount ? 'מה הסכום?' : 'מה מתאים לך?'}</h2>}
      <OptionCards key={state.path.join('.')} state={state} options={options} />
    </>
  );
}

export function WayOn({ state, option }: { state: WalkState; option: Option | undefined }) {
  if (!option) {
    return (
      <Link
        to={{ search: doneSearch(state.path) }}
        className={`${buttonClass()} ${styles.way ?? ''} ${styles.done ?? ''}`}
      >
        <Icon name="check" />
        סיימתי
      </Link>
    );
  }
  return (
    <Link
      to={{ search: walkSearch(pathTo(state.walk, state.path, option)) }}
      className={`${buttonClass()} ${styles.way ?? ''}`}
    >
      ממשיכים
      <Icon name="open" />
    </Link>
  );
}

/** One part of the line for every screen, and one more is full on every screen. */
export function Progress({ passed, ahead }: { passed: number; ahead: Ahead }) {
  const total = passed + ahead.most;
  return (
    <span
      className={styles.progress}
      role="img"
      aria-label={`שלב ${String(passed)} מתוך ${String(total)}`}
    >
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          data-full={i < passed || undefined}
          data-now={i === passed - 1 || undefined}
        />
      ))}
    </span>
  );
}

function LooseStep({ state, step }: { state: WalkState; step: GuideStep }) {
  const { head, more, list } = stepText(step.body);
  return (
    <li>
      <h3>{head}</h3>
      {more && <p>{more}</p>}
      <KnowledgeBox knowledge={list} />
      <KnowledgeBox knowledge={knowledgeOf(step.popup)} />
      <ShortLinks step={step} links={state.process.links} />
      <Doubt steps={[step]} />
    </li>
  );
}

/** Documents and notes that stand beside the chart, so nothing of the source is lost. */
export function Loose({ state }: { state: WalkState }) {
  const { loose } = state.walk;
  if (loose.length === 0) return null;
  return (
    <details className={styles.loose}>
      <summary>
        <GuideIcon name="page" />
        עוד מסמכים ומידע
        <span>{loose.length}</span>
      </summary>
      <ul>
        {loose.map((step) => (
          <LooseStep key={step.id} state={state} step={step} />
        ))}
      </ul>
    </details>
  );
}
