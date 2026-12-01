import { FormField } from '../../../ui/form-field.tsx';
import type { Filters } from '../../../catalog-filter.ts';
import type { Supplier } from '../../../catalog-model.ts';
import { countByUnit } from '../model/counts.ts';
import { optionsFor } from '../model/filters.ts';
import { clearFilters, withoutTag } from '../model/filter-groups.ts';
import { answerUnit, selectedUnitKey } from '../model/unit-answer.ts';
import { recordSearch } from '../model/popular-searches.ts';
import { useMyUnitId } from './use-catalog-hints.ts';
import { ActiveFilters } from './active-filters.tsx';
import { AnswerPills, type Answer } from './answer-pills.tsx';
import { GuidedUnit } from './guided-unit.tsx';
import styles from './catalog.module.css';
import { usage } from '../../../lib/usage-signal.ts';

interface Props {
  filters: Filters;
  suppliers: Supplier[];
  setFilters: (filters: Filters) => void;
  /** Changes the text in the box; the caller also decides what an empty box means. */
  setQuery: (query: string) => void;
}

function SearchBox({ value, change }: { value: string; change: (query: string) => void }) {
  return (
    <FormField
      field={{
        label: 'חיפוש ספקים',
        hint: 'אפשר לחפש בשם ספק, בשם קודם, בתחום או במספר ח.פ. / ע.ר.',
      }}
      input={{
        ...usage('catalog.search'),
        type: 'search',
        value,
        onChange: (e) => {
          change(e.currentTarget.value);
        },
        onKeyDown: (e) => {
          if (e.key === 'Enter') recordSearch(e.currentTarget.value);
        },
      }}
    />
  );
}

function answersOf(filters: Filters, suppliers: Supplier[]): Answer[] {
  const options = optionsFor(suppliers, filters);
  const nameOf = (list: { value: string; label: string }[], id: string) =>
    list.find((choice) => choice.value === id)?.label ?? id;
  const answers: Answer[] = [];
  if (filters.query.trim()) answers.push({ key: 'query', text: filters.query.trim() });
  if (filters.category)
    answers.push({ key: 'category', text: nameOf(options.category, filters.category) });
  if (filters.unit) answers.push({ key: 'unit', text: nameOf(options.unit, filters.unit) });
  return answers;
}

/** The box, the answers so far as pills, question 2 and the active detailed filters. */
export function SearchPanel({ filters, suppliers, setFilters, setQuery }: Props) {
  const entries = filters.category ? countByUnit(suppliers, filters.category) : [];
  const selected = selectedUnitKey(filters, entries);
  const myUnitId = useMyUnitId();
  const remove = (key: Answer['key']) => {
    if (key === 'query') setQuery('');
    else if (key === 'unit') setFilters(withoutTag(filters, 'unit'));
    else setFilters({ ...withoutTag(filters, 'category'), unit: '' });
  };
  return (
    <search aria-label="חיפוש וסינון ספקים" className={styles.searchPanel}>
      <SearchBox value={filters.query} change={setQuery} />
      <AnswerPills answers={answersOf(filters, suppliers)} remove={remove} />
      {filters.category && (
        <GuidedUnit
          entries={entries}
          selected={selected}
          myUnitId={myUnitId}
          onSelect={(key) => {
            setFilters(answerUnit(filters, suppliers, { key, selected }));
          }}
        />
      )}
      <ActiveFilters
        filters={filters}
        suppliers={suppliers}
        remove={(key) => {
          setFilters(withoutTag(filters, key));
        }}
        clear={() => {
          setFilters(clearFilters(filters));
        }}
      />
    </search>
  );
}
