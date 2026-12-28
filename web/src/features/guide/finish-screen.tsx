// The end of a process (issue #540, Menash 28.12.2026: "לא ברור מתי סיימתי תהליך"): a full green
// screen that cannot be missed, with what was picked and where to go next. A process that ended
// with a refusal gets a quiet screen instead, with nothing to celebrate.
import type { Ref } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../ui/icon.tsx';
import type { GuideIndex, GuideStep } from './api/guide.ts';
import { Scene } from './art/scene.tsx';
import { GuideIcon } from './guide-icon.tsx';
import { stepText } from './model/knowledge.ts';
import { nextProcesses, processPath } from './model/links.ts';
import { coverOf } from './model/scenes.ts';
import { isEnd, pathBefore, picksOf } from './model/walk.ts';
import { GOING_BACK } from './use-walk-motion.ts';
import { BackLink, walkSearch, type WalkState } from './walk-parts.tsx';
import styles from './finish.module.css';

const PAPERS = 32;
function Confetti() {
  return (
    <span className={styles.confetti} aria-hidden="true">
      {Array.from({ length: PAPERS }, (_, i) => (
        <span
          key={i}
          style={{
            insetInlineStart: `${String((i * 37) % 100)}%`,
            animationDelay: `${String((i % 9) * 130)}ms`,
            rotate: `${String(i * 47)}deg`,
          }}
        />
      ))}
    </span>
  );
}

function Picks({ steps }: { steps: readonly GuideStep[] }) {
  if (steps.length === 0) return null;
  return (
    <ul className={styles.picks} aria-label="הבחירות שלך">
      {steps.map((step) => (
        <li key={step.id}>
          <Icon name="check" />
          <span>{stepText(step.body).head}</span>
        </li>
      ))}
    </ul>
  );
}

function NextProcess({ index, id }: { index: GuideIndex; id: number }) {
  const process = index.processes.find((p) => p.id === id);
  if (!process) return null;
  return (
    <Link to={processPath(id)} className={styles.next}>
      <Scene name={coverOf(process.title)} className={styles.picture} />
      <span>
        <small>התהליך הבא</small> <strong>{process.title}</strong>
      </span>
      <Icon name="open" />
    </Link>
  );
}

function Exits() {
  return (
    <div className={styles.exits}>
      <Link to="/guide" state={GOING_BACK}>
        <GuideIcon name="grid" />
        כל התהליכים
      </Link>
      <Link to={{ search: '' }} state={GOING_BACK}>
        <Icon name="refresh" />
        מההתחלה
      </Link>
    </div>
  );
}

/** The request was closed or sent back, so the process did not go through. */
const STOPPED = /נסגרת|מוחזרת/u;

interface Props {
  state: WalkState;
  step: GuideStep;
  heading: Ref<HTMLHeadingElement>;
}

export function FinishScreen({ state, step, heading }: Props) {
  const { index, process, walk, path } = state;
  const stopped = STOPPED.test(step.body);
  const before = isEnd(walk, path) ? pathBefore(walk, path) : path;
  return (
    <section className={styles.finish} data-stopped={stopped} aria-label={process.title}>
      {!stopped && <Confetti />}
      <div className={styles.back}>
        <BackLink to={{ search: walkSearch(before) }} />
      </div>
      <div className={styles.column}>
        <span className={styles.medal}>
          {stopped ? <GuideIcon name="flag" /> : <Icon name="check" />}
        </span>
        <h1 ref={heading} tabIndex={-1}>
          {stopped ? 'המסלול נעצר כאן' : 'סיימת!'}
        </h1>
        <p>{stopped ? step.body : process.title}</p>
        {!stopped && <Picks steps={picksOf(walk, path)} />}
        {nextProcesses(process.links, step.id).map((id) => (
          <NextProcess key={id} index={index} id={id} />
        ))}
        <Exits />
      </div>
    </section>
  );
}
