// One process of the procurement guide (issue #496): its steps in reading order, who is
// responsible for each, and for "פתיחת ספק חדש" the documents a new supplier brings.
import { useLoaderData } from 'react-router';
import { DataTable } from '../../ui/data-table.tsx';
import { PageHeader } from '../../ui/page-header.tsx';
import { loadGuideProcess, type GuideIndex, type GuideProcess } from './api/guide.ts';
import { GuideSource } from './guide-source.tsx';
import { flow } from './model/flow.ts';
import { StepCard } from './step-card.tsx';
import styles from './guide.module.css';

export const loader = loadGuideProcess;

const NEW_SUPPLIER = 'פתיחת ספק חדש';

function Legend({ index, process }: { index: GuideIndex; process: GuideProcess }) {
  const used = new Set(process.steps.map((s) => s.party_id));
  const parties = index.parties.filter((p) => used.has(p.id));
  if (parties.length === 0) return null;
  return (
    <section aria-labelledby="guide-legend" className={styles.legend}>
      <h2 id="guide-legend">מי אחראי</h2>
      <ul>
        {parties.map((p) => (
          <li key={p.id} className={styles.party}>
            <span className={styles.dot} style={{ background: p.color }} aria-hidden="true" />
            {p.name}
          </li>
        ))}
      </ul>
    </section>
  );
}

function SupplierDocuments({ rows }: { rows: GuideIndex['supplier_documents'] }) {
  const mark = (needed: boolean) => (needed ? 'נדרש' : '—');
  return (
    <DataTable
      caption="מסמכים לפתיחת ספק"
      columns={[
        { id: 'requirement', label: 'סוג אישור' },
        { id: 'licensed', label: 'עוסק מורשה' },
        { id: 'exempt', label: 'עוסק פטור ממע"מ' },
        { id: 'nonprofit', label: 'עמותה' },
      ]}
      rows={rows.map((row) => ({
        id: row.requirement,
        cells: {
          requirement: row.requirement,
          licensed: mark(row.licensed_dealer),
          exempt: mark(row.exempt_dealer),
          nonprofit: mark(row.nonprofit),
        },
      }))}
    />
  );
}

export function ProcessPage() {
  const { index, process } = useLoaderData<typeof loader>();
  const items = flow(process);
  const names = new Map(process.steps.map((s) => [s.id, s.body]));
  // The chart's own title is shown as a heading above its steps, so it is not repeated as lead.
  const hasTitle = process.steps.some((s) => s.kind === 'title');
  return (
    <div className={styles.page}>
      <PageHeader
        title={process.title}
        {...(process.subtitle && !hasTitle ? { lead: process.subtitle } : {})}
        back={{ to: '/guide', label: 'כל התהליכים' }}
      />
      <GuideSource />
      <Legend index={index} process={process} />
      <ol className={styles.steps} aria-label="שלבי התהליך">
        {items.map((item) => (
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
      {process.title === NEW_SUPPLIER && <SupplierDocuments rows={index.supplier_documents} />}
    </div>
  );
}
