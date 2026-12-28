// One screen of the walk through a guide process (issues #504 and #540, designs approved by Menash
// on 27 and 28.12.2026): a picture of the step, a few large words, the added knowledge by its
// shape, and the options the Excel chart draws from it. Picking one slides to the next screen.
import type { GuideIndex, GuideProcess, GuideStep } from './api/guide.ts';
import { Scene } from './art/scene.tsx';
import { FinishScreen } from './finish-screen.tsx';
import { GuideIcon } from './guide-icon.tsx';
import { KnowledgeBox } from './knowledge-box.tsx';
import { knowledgeOf, stepText } from './model/knowledge.ts';
import { nextProcesses } from './model/links.ts';
import { leftText, screensAhead, screensPassed, type Ahead } from './model/progress.ts';
import { coverOf, sceneOf } from './model/scenes.ts';
import { buildWalk, isEnd, optionsAfter, pathBefore, readPath, startPath } from './model/walk.ts';
import type { Option } from './model/walk.ts';
import { useWalkMotion } from './use-walk-motion.ts';
import { Doubt, OtherProcesses, ShortLinks, Who } from './walk-details.tsx';
import { BackLink, Loose, Options, Progress, walkSearch, WayOn } from './walk-parts.tsx';
import type { WalkState } from './walk-parts.tsx';
import styles from './walk.module.css';

interface Current {
  readonly state: WalkState;
  /** None on the opening screen of a process with several starting points. */
  readonly step: GuideStep | undefined;
  readonly options: readonly Option[];
  readonly ahead: Ahead;
}

function Stage({ current }: { current: Current }) {
  const { state, step, options, ahead } = current;
  const { process, walk, path } = state;
  const steps = options.map((option) => option.step);
  const opening = path.length <= startPath(walk).length;
  return (
    <div className={styles.stage}>
      <Scene
        key={path.join('.')}
        name={step ? sceneOf(step, steps) : coverOf(process.title)}
        className={styles.scene}
        moving
      />
      <div className={styles.bar}>
        <BackLink to={opening ? '/guide' : { search: walkSearch(pathBefore(walk, path)) }} />
        <div className={styles.trip}>
          <span>{process.title}</span>
          <Progress key={path.join('.')} passed={screensPassed(walk, path)} ahead={ahead} />
        </div>
      </div>
    </div>
  );
}

function Left({ ahead }: { ahead: Ahead }) {
  const last = ahead.most === 0;
  return (
    <p className={styles.left} data-last={last}>
      {last && <GuideIcon name="flag" />}
      {leftText(ahead)}
    </p>
  );
}

const LONG_TEXT = 60;

function StepParts({ state, step, last }: { state: WalkState; step: GuideStep; last: boolean }) {
  const { more, list } = stepText(step.body);
  const { links } = state.process;
  const asides = state.walk.asides.get(step.id) ?? [];
  return (
    <>
      {more && <p className={styles.more}>{more}</p>}
      <KnowledgeBox knowledge={list} />
      <KnowledgeBox knowledge={knowledgeOf(step.popup)} />
      {asides.map((aside) => (
        <KnowledgeBox
          key={aside.id}
          knowledge={{ kind: 'text', title: 'שימו לב', text: aside.body }}
        />
      ))}
      {[step, ...asides].map((one) => (
        <ShortLinks key={one.id} step={one} links={links} />
      ))}
      {/* On the last step the finish screen offers the next process. */}
      {!last && <OtherProcesses index={state.index} ids={nextProcesses(links, step.id)} />}
    </>
  );
}

interface Motion {
  readonly heading: ReturnType<typeof useWalkMotion>;
}

/** Everything the screen says that may still carry a "not checked" mark. */
function shownSteps({ state, step, options }: Current): GuideStep[] {
  const own = step ? [step, ...(state.walk.asides.get(step.id) ?? [])] : [];
  return options.length > 1 ? [...own, ...options.map((option) => option.step)] : own;
}

function Panel({ current, heading }: { current: Current } & Motion) {
  const { state, step, options, ahead } = current;
  const head = step ? stepText(step.body).head : 'מאיפה מתחילים?';
  const fork = options.length > 1;
  return (
    <div className={styles.panel}>
      <Left ahead={ahead} />
      {step && <Who index={state.index} id={step.party_id} />}
      <h1 ref={heading} tabIndex={-1} data-long={head.length > LONG_TEXT}>
        {head}
      </h1>
      {step && <StepParts state={state} step={step} last={options.length === 0} />}
      {fork && <Options state={state} options={options} />}
      <Doubt steps={shownSteps(current)} options={options} />
      {!fork && <WayOn state={state} option={options[0]} />}
      {state.path.length <= 1 && <Loose state={state} />}
    </div>
  );
}

interface Props {
  index: GuideIndex;
  process: GuideProcess;
  /** The path as written in the address. */
  path: string | null;
  /** The visitor said the last step is done. */
  done: boolean;
}

export function WalkScreen({ index, process, path: written, done }: Props) {
  const walk = buildWalk(process);
  const path = readPath(walk, written);
  const state = { index, process, walk, path };
  const step = walk.byId.get(path.at(-1) ?? 0);
  const options = optionsAfter(walk, path);
  const finished = isEnd(walk, path) || (done && options.length === 0);
  const heading = useWalkMotion(`${path.join('.')}${finished ? ' done' : ''}`);
  if (step && finished) return <FinishScreen state={state} step={step} heading={heading} />;
  const current = { state, step, options, ahead: screensAhead(walk, path) };
  return (
    <section className={styles.walk} aria-label={process.title}>
      <Stage current={current} />
      <Panel current={current} heading={heading} />
    </section>
  );
}
