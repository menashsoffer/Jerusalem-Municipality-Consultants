// All the steps of one guide process in reading order (issue #496), for whoever prefers to see
// the whole process at once instead of walking through it.
import type { GuideIndex, GuideProcess } from './api/guide.ts';
import { flow } from './model/flow.ts';
import { StepCard } from './step-card.tsx';
import { Party } from './step-details.tsx';
import styles from './guide.module.css';

function Legend({ index, process }: { index: GuideIndex; process: GuideProcess }) {
  const used = new Set(process.steps.map((s) => s.party_id));
  const parties = index.parties.filter((p) => used.has(p.id));
  if (parties.length === 0) return null;
  return (
    <section aria-labelledby="guide-legend" className={styles.legend}>
      <h2 id="guide-legend">מי אחראי</h2>
      <ul>
        {parties.map((p) => (
          <li key={p.id}>
            <Party index={index} id={p.id} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ProcessList({ index, process }: { index: GuideIndex; process: GuideProcess }) {
  const names = new Map(process.steps.map((s) => [s.id, s.body]));
  return (
    <>
      <Legend index={index} process={process} />
      <ol className={styles.steps} aria-label="שלבי התהליך">
        {flow(process).map((item) => (
          <StepCard
            key={item.step.id}
            item={item}
            context={{
              index,
              names,
              links: process.links.filter((link) => link.step_id === item.step.id),
            }}
          />
        ))}
      </ol>
    </>
  );
}
