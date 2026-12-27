import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { Supplier } from '../../../catalog-model.ts';
import { suggest, type SuggestionCategory } from '../model/suggestions.ts';
import {
  flattenSuggestions,
  moveActive,
  GROUP_LABELS,
  GROUP_ORDER,
  type GuidedOption,
} from '../model/guided-options.ts';
import { Icon } from '../../../ui/icon.tsx';
import styles from './guided.module.css';

export interface GuidedPick {
  kind: GuidedOption['kind'];
  id: string;
}

interface Props {
  suppliers: Supplier[];
  categories: SuggestionCategory[];
  onPick: (pick: GuidedPick) => void;
  onSearch: (text: string) => void;
}

/** Focus the box on a computer; on a touch screen the keyboard would pop up. */
function useDesktopFocus() {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // jsdom has no matchMedia.
    const has = typeof globalThis.matchMedia === 'function';
    if (has && globalThis.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      ref.current?.focus();
    }
  }, []);
  return ref;
}

function useBoxState(props: Props, listId: string) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(true);
  const [active, setActive] = useState(-1);
  const options = useMemo(
    () => flattenSuggestions(suggest(text, props.suppliers, props.categories), listId),
    [text, props.suppliers, props.categories, listId],
  );
  const shown = open && options.length > 0;
  const choose = (option: GuidedOption) => {
    props.onPick({ kind: option.kind, id: option.id });
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (step !== 0) {
      e.preventDefault();
      setOpen(true);
      setActive(moveActive(active, step, options.length));
    } else if (e.key === 'Escape') {
      setOpen(false);
      setActive(-1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const option = shown ? options[active] : undefined;
      if (option) choose(option);
      else if (text.trim() !== '') props.onSearch(text.trim());
    }
  };
  const change = (value: string) => {
    setText(value);
    setOpen(true);
    setActive(-1);
  };
  return { text, shown, active, options, choose, onKeyDown, change };
}

function OptionRow(props: { option: GuidedOption; selected: boolean; choose: () => void }) {
  const { option, selected, choose } = props;
  return (
    <li
      id={option.domId}
      role="option"
      aria-selected={selected}
      className={styles.option}
      onMouseDown={(e) => {
        e.preventDefault();
      }}
      onClick={choose}
      onKeyDown={(e) => {
        if (e.key === 'Enter') choose();
      }}
    >
      <span>{option.label}</span>
      {option.detail !== '' && <bdi className={styles.optionDetail}>{option.detail}</bdi>}
    </li>
  );
}

export function GuidedBox(props: Props) {
  const listId = useId();
  const ref = useDesktopFocus();
  const box = useBoxState(props, listId);
  const activeId = box.options[box.active]?.domId;
  return (
    <div className={styles.box}>
      <span className={styles.lens} aria-hidden="true">
        <Icon name="search" />
      </span>
      <input
        ref={ref}
        type="text"
        role="combobox"
        className={styles.input}
        aria-label="חיפוש ספק, תחום, יחידה או ח.פ."
        placeholder="למשל: יועץ תנועה"
        aria-expanded={box.shown}
        aria-controls={`${listId}-list`}
        aria-autocomplete="list"
        aria-activedescendant={box.shown ? activeId : undefined}
        autoComplete="off"
        value={box.text}
        onChange={(e) => {
          box.change(e.currentTarget.value);
        }}
        onKeyDown={box.onKeyDown}
      />
      <div role="status" aria-live="polite" className={styles.srOnly}>
        {box.shown ? `${String(box.options.length)} הצעות` : ''}
      </div>
      <div id={`${listId}-list`} role="listbox" className={styles.list} hidden={!box.shown}>
        {GROUP_ORDER.map((kind) => (
          <OptionGroup key={kind} kind={kind} options={box.options} box={{ activeId, ...box }} />
        ))}
      </div>
    </div>
  );
}

interface GroupProps {
  kind: GuidedOption['kind'];
  options: GuidedOption[];
  box: { activeId: string | undefined; choose: (option: GuidedOption) => void };
}

function OptionGroup({ kind, options, box }: GroupProps) {
  const group = options.filter((o) => o.kind === kind);
  if (group.length === 0) return null;
  return (
    <ul role="group" aria-label={GROUP_LABELS[kind]} className={styles.group}>
      <li role="presentation" aria-hidden="true" className={styles.groupTitle}>
        {GROUP_LABELS[kind]}
      </li>
      {group.map((option) => (
        <OptionRow
          key={option.domId}
          option={option}
          selected={option.domId === box.activeId}
          choose={() => {
            box.choose(option);
          }}
        />
      ))}
    </ul>
  );
}
