// One screen of the walk through a guide process (issue #504, design approved by Menash on
// 27.12.2026): a picture of the step, its text, and the options the Excel chart draws from it.
// Picking an option slides to the next screen.
import { Link } from 'react-router';
import { buttonClass } from '../../ui/button.tsx';
import { Icon } from '../../ui/icon.tsx';
import type { GuideIndex, GuideProcess, GuideStep } from './api/guide.ts';
import { Scene } from './art/scene.tsx';
import { asksAmount, coverOf, sceneOf } from './model/scenes.ts';
import {
  buildWalk,
  optionsAfter,
  pathBefore,
  picksOf,
  readPath,
  startPath,
  stepsAhead,
} from './model/walk.ts';
import type { Option } from './model/walk.ts';
import { Explanation, Marks, Party, StepLinks } from './step-details.tsx';
import { GOING_BACK, useWalkMotion } from './use-walk-motion.ts';
import { Confetti, firstLine, Loose, Options, Progress, walkSearch, WayOn } from './walk-parts.tsx';
import type { WalkState } from './walk-parts.tsx';
import styles from './walk.module.css';

interface Current {
  readonly state: WalkState;
  /** None on the opening screen of a process with several starting points. */
  readonly step: GuideStep | undefined;
  readonly options: readonly Option[];
}

/** The end shape says "you finished" and then how to use the Excel buttons, which are not here. */
const END_LINES = 2;
function headline(step: GuideStep | undefined): string {
  if (!step) return 'מאיפה מתחילים?';
  return step.kind === 'end' ? step.body.split('\n').slice(0, END_LINES).join(', ') : step.body;
}

function BackLink({ walk, path }: Pick<WalkState, 'walk' | 'path'>) {
  const opening = path.length <= startPath(walk).length;
  const to = opening ? '/guide' : { search: walkSearch(pathBefore(walk, path)) };
  return (
    <Link to={to} state={GOING_BACK} className={styles.back}>
      <Icon name="back" />
      חזרה
    </Link>
  );
}

function Stage({ current }: { current: Current }) {
  const { state, step, options } = current;
  const { process, walk, path } = state;
  const steps = options.map((option) => option.step);
  const done = Math.max(1, path.length);
  const over = step !== undefined && options.length === 0;
  return (
    <div className={styles.stage}>
      <Scene
        key={path.join('.')}
        name={step ? sceneOf(step, steps) : coverOf(process.title)}
        className={styles.scene}
        moving
      />
      {over && <Confetti />}
      <div className={styles.bar}>
        <BackLink walk={walk} path={path} />
        <span className={styles.name}>{process.title}</span>
      </div>
      <Progress done={done} total={path.length + stepsAhead(walk, path)} />
    </div>
  );
}

function Picks({ state }: { state: WalkState }) {
  const picks = picksOf(state.walk, state.path);
  if (picks.length === 0) return null;
  return (
    <p className={styles.picks}>
      הבחירות שלך:{' '}
      {picks.map((step) => (
        <span key={step.id}>{firstLine(step)}</span>
      ))}
    </p>
  );
}

function StepText({
  index,
  process,
  step,
}: { step: GuideStep } & Omit<WalkState, 'walk' | 'path'>) {
  return (
    <>
      <p className={styles.meta}>
        <Marks step={step} />
      </p>
      <Explanation step={step} />
      <StepLinks links={process.links.filter((link) => link.step_id === step.id)} index={index} />
    </>
  );
}

function Finish({ step }: { step: GuideStep | undefined }) {
  return (
    <div className={styles.finish}>
      {step?.kind !== 'end' && <p>כאן התרשים מסתיים. כל הכבוד, עברת את כל המסלול!</p>}
      <Link to={{ search: '' }} state={GOING_BACK} className={buttonClass()}>
        מתחילים מההתחלה
      </Link>
      <Link to="/guide" state={GOING_BACK} className={buttonClass('secondary')}>
        לכל התהליכים
      </Link>
    </div>
  );
}

function Choice({ current }: { current: Current }) {
  const { state, step, options } = current;
  const [first, ...others] = options;
  if (!first) return <Finish step={step} />;
  if (others.length === 0) return <WayOn state={state} option={first} />;
  const amount = asksAmount(options.map((option) => option.step));
  return (
    <>
      {step && <h2>{amount ? 'מה הסכום?' : 'מה מתאים למקרה שלך?'}</h2>}
      <Options key={state.path.join('.')} state={state} options={options} />
    </>
  );
}

interface Props {
  index: GuideIndex;
  process: GuideProcess;
  /** The path as written in the address. */
  path: string | null;
}

export function WalkScreen({ index, process, path: written }: Props) {
  const walk = buildWalk(process);
  const path = readPath(walk, written);
  const state = { index, process, walk, path };
  const step = walk.byId.get(path.at(-1) ?? 0);
  const current = { state, step, options: optionsAfter(walk, path) };
  const heading = useWalkMotion(path.join('.'));
  return (
    <section className={styles.walk} aria-label={process.title}>
      <Stage current={current} />
      <div className={styles.panel}>
        <Picks state={state} />
        {step && <Party index={index} id={step.party_id} />}
        <h1 ref={heading} tabIndex={-1}>
          {headline(step)}
        </h1>
        {step && <StepText index={index} process={process} step={step} />}
        <Choice current={current} />
        {path.length <= 1 && <Loose state={state} />}
      </div>
    </section>
  );
}
