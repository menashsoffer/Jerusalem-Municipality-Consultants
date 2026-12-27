// The pieces of a walk screen (issue #504): the option cards, the way on, the progress dots, and
// the confetti at the end.
import { Link } from 'react-router';
import { buttonClass } from '../../ui/button.tsx';
import { Icon } from '../../ui/icon.tsx';
import type { GuideIndex, GuideProcess, GuideStep } from './api/guide.ts';
import { Scene } from './art/scene.tsx';
import { optionScene } from './model/scenes.ts';
import { pathTo, type Option, type Walk } from './model/walk.ts';
import { Explanation, Mark, Marks, Party, StepLinks } from './step-details.tsx';
import styles from './walk.module.css';

export interface WalkState {
  readonly index: GuideIndex;
  readonly process: GuideProcess;
  readonly walk: Walk;
  readonly path: readonly number[];
}

export const walkSearch = (path: readonly number[]) =>
  path.length > 0 ? `?path=${path.join('.')}` : '';

const FIRST_CARD_DELAY = 120;
const NEXT_CARD_DELAY = 70;
/** Cards come in one after the other. */
export const cardDelay = (at: number) => ({
  animationDelay: `${String(FIRST_CARD_DELAY + at * NEXT_CARD_DELAY)}ms`,
});

export const firstLine = (step: GuideStep) => step.body.split('\n')[0] ?? step.body;

export function Options({ state, options }: { state: WalkState; options: readonly Option[] }) {
  const steps = options.map((option) => option.step);
  return (
    <ul className={styles.options} aria-label="אפשרויות" data-many={options.length > 5}>
      {options.map((option, at) => (
        <li key={option.to} style={cardDelay(at)}>
          <Link
            to={{ search: walkSearch(pathTo(state.walk, state.path, option)) }}
            className={styles.option}
          >
            <Scene name={optionScene(steps, at)} className={styles.picture} />
            <span className={styles.optionText}>
              <strong>{option.step.body}</strong>
              <span className={styles.meta}>
                <Party index={state.index} id={option.step.party_id} />
                <Marks step={option.step} />
                {!option.verified && <Mark>החיבור לא אומת</Mark>}
              </span>
            </span>
            <Icon name="open" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function WayOn({ state, option }: { state: WalkState; option: Option }) {
  return (
    <div className={styles.wayOn}>
      <Link
        to={{ search: walkSearch(pathTo(state.walk, state.path, option)) }}
        className={buttonClass()}
      >
        ממשיכים
        <Icon name="open" />
      </Link>
      <p>
        השלב הבא: {firstLine(option.step)} {!option.verified && <Mark>החיבור לא אומת</Mark>}
      </p>
    </div>
  );
}

const MOST_DOTS = 16;
export function Progress({ done, total }: { done: number; total: number }) {
  const dots = Math.min(total, MOST_DOTS);
  const filled = Math.round((done / total) * dots);
  return (
    <div
      className={styles.progress}
      role="img"
      aria-label={`שלב ${String(done)} מתוך ${String(total)} לכל היותר`}
    >
      {Array.from({ length: dots }, (_, i) => (
        <span key={i} data-done={i < filled || undefined} />
      ))}
    </div>
  );
}

const PAPERS = 20;
export function Confetti() {
  return (
    <span className={styles.confetti} aria-hidden="true">
      {Array.from({ length: PAPERS }, (_, i) => (
        <span
          key={i}
          style={{
            insetInlineStart: `${String((i * 37) % 100)}%`,
            animationDelay: `${String((i % 7) * 120)}ms`,
            rotate: `${String(i * 47)}deg`,
          }}
        />
      ))}
    </span>
  );
}

/** Documents and notes that stand beside the chart, so nothing of the source is lost. */
export function Loose({ state }: { state: WalkState }) {
  const { loose } = state.walk;
  if (loose.length === 0) return null;
  return (
    <details className={styles.loose}>
      <summary>עוד מידע ומסמכים בתהליך ({loose.length})</summary>
      <ul>
        {loose.map((step) => (
          <li key={step.id}>
            <p>{step.body}</p>
            <Marks step={step} />
            <Explanation step={step} />
            <StepLinks
              links={state.process.links.filter((link) => link.step_id === step.id)}
              index={state.index}
            />
          </li>
        ))}
      </ul>
    </details>
  );
}
