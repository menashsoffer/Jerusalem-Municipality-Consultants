import { useDeferredValue, useEffect, useId, useState, type KeyboardEvent } from 'react';

import { useCatalogSnapshot } from '../../data/react-catalog.ts';
import { freshToken } from '../../data/rpc.ts';
import { loadSnapshot } from '../../data/site.ts';
import { Dialog } from '../../ui/dialog.tsx';
import { FormField } from '../../ui/form-field.tsx';
import { Icon } from '../../ui/icon.tsx';
import { quickResults, type Result, type Screen } from './results.ts';
import styles from './quick-search.module.css';

export const QUICK_SEARCH = 'quick-search';

/** The screen the search was opened on may not need the suppliers, so they load here. */
function useSuppliers() {
  const state = useCatalogSnapshot();
  const loaded = !!state?.catalog;
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (loaded) return;
    freshToken()
      .then((token) => loadSnapshot(token))
      .catch(() => {
        setFailed(true);
      });
  }, [loaded]);
  return { state, message: loaded ? '' : failed ? 'רשימת הספקים לא נטענה.' : 'טוען ספקים…' };
}

const STEPS: Readonly<Record<string, number>> = { ArrowDown: 1, ArrowUp: -1 };

function close() {
  const dialog = document.getElementById(QUICK_SEARCH);
  if (dialog instanceof HTMLDialogElement) dialog.close();
}

const reveal = (element: HTMLElement | null) => {
  element?.scrollIntoView({ block: 'nearest' });
};

interface OptionsProps {
  id: string;
  results: readonly Result[];
  active: number;
  choose: (result: Result) => void;
}

/** The keyboard stays in the field (aria-activedescendant); the options take the mouse only. */
function Options({ id, results, active, choose }: OptionsProps) {
  return (
    <ul id={id} role="listbox" aria-label="תוצאות" className={styles.results}>
      {results.map((result, index) => (
        // eslint-disable-next-line jsx-a11y-x/click-events-have-key-events
        <li
          key={result.to}
          ref={index === active ? reveal : undefined}
          id={`${id}-${String(index)}`}
          role="option"
          aria-selected={index === active}
          className={styles.result}
          onClick={() => {
            choose(result);
          }}
        >
          <Icon name={result.icon} />
          <bdi>{result.title}</bdi>
          <span className={styles.note}>{result.note}</span>
        </li>
      ))}
    </ul>
  );
}

export interface SiteRouter {
  navigate: (to: string) => unknown;
  routes: readonly Screen[];
}

/** Ctrl+K: jump to a supplier by name or number, or to a screen (navigation-spec-he.md 11). */
export function QuickSearch({ router }: { router: SiteRouter }) {
  const list = useId();
  const { state, message } = useSuppliers();
  const [typed, setTyped] = useState('');
  const [active, setActive] = useState(0);
  const site = {
    access: state?.access ?? null,
    suppliers: state?.suppliers ?? [],
    // The first top route is the staff site; the supplier area comes after it.
    screens: router.routes[0]?.children ?? [],
  };
  const results = quickResults(useDeferredValue(typed), site);
  const choose = (result: Result) => {
    close();
    router.navigate(result.to);
  };
  const press = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    const step = STEPS[event.key];
    const chosen = results[active];
    if (step) setActive((active + step + results.length) % results.length);
    else if (event.key === 'Enter' && chosen) choose(chosen);
    else return;
    event.preventDefault();
  };
  return (
    <Dialog id={QUICK_SEARCH} title="חיפוש מהיר">
      <FormField
        field={{ label: 'שם ספק, ח.פ. או מסך' }}
        input={{
          type: 'text',
          role: 'combobox',
          autoComplete: 'off',
          value: typed,
          'aria-expanded': true,
          'aria-controls': list,
          'aria-activedescendant': `${list}-${String(active)}`,
          onKeyDown: press,
          onChange: (event) => {
            setTyped(event.currentTarget.value);
            setActive(0);
          },
        }}
      />
      <p role="status" className={styles.note}>
        {message}
      </p>
      <Options id={list} results={results} active={active} choose={choose} />
    </Dialog>
  );
}
