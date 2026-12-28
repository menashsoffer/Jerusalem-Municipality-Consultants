// One process of the procurement guide (issues #496, #504). It opens as a walk, one screen per
// step; "כל השלבים ברשימה" shows the whole process at once. For "פתיחת ספק חדש" it also shows the
// documents a new supplier brings.
import { Link, useLoaderData, useSearchParams } from 'react-router';
import type { ShouldRevalidateFunctionArgs } from 'react-router';
import { DataTable } from '../../ui/data-table.tsx';
import { PageHeader } from '../../ui/page-header.tsx';
import { loadGuideProcess, type GuideIndex } from './api/guide.ts';
import { GuideFrame } from './guide-frame.tsx';
import { ProcessList } from './process-list.tsx';
import { DONE } from './walk-parts.tsx';
import { WalkScreen } from './walk-screen.tsx';

export const loader = loadGuideProcess;

/** A step of the walk changes only the address's search, and the whole process is already here. */
export function shouldRevalidate(args: ShouldRevalidateFunctionArgs): boolean {
  const { currentUrl, nextUrl, defaultShouldRevalidate } = args;
  const walking = currentUrl.pathname === nextUrl.pathname && currentUrl.search !== nextUrl.search;
  return !walking && defaultShouldRevalidate;
}

const NEW_SUPPLIER = 'פתיחת ספק חדש';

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
  const [search] = useSearchParams();
  const all = search.get('view') === 'all';
  // The chart's own title is shown as a heading above its steps, so it is not repeated as lead.
  const hasTitle = process.steps.some((s) => s.kind === 'title');
  return (
    <GuideFrame brief={!all}>
      {all ? (
        <>
          <PageHeader
            title={process.title}
            {...(process.subtitle && !hasTitle ? { lead: process.subtitle } : {})}
            back={{ to: '/guide', label: 'כל התהליכים' }}
          />
          <Link to={{ search: '' }}>מעבר למסלול, שלב אחר שלב</Link>
          <ProcessList index={index} process={process} />
        </>
      ) : (
        <>
          <WalkScreen
            index={index}
            process={process}
            path={search.get('path')}
            done={search.has(DONE)}
          />
          <Link to={{ search: '?view=all' }}>כל השלבים ברשימה</Link>
        </>
      )}
      {process.title === NEW_SUPPLIER && <SupplierDocuments rows={index.supplier_documents} />}
    </GuideFrame>
  );
}
