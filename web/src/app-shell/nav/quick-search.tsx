// Quick search in the top bar (navigation-spec-he.md 3.1 and 4): a field in the centre of the
// upper tier on a computer, a search button that opens a full-width field on a phone. Enter
// opens the catalog with the query in the address (/catalog?q=...).
import { useEffect, useRef, useState, type Ref, type RefObject, type SyntheticEvent } from 'react';
import { useNavigate } from 'react-router';
import { IconButton } from '../../ui/icon-button.tsx';
import { Icon } from '../../ui/icon.tsx';
import styles from './nav.module.css';

const PANEL_ID = 'quick-search-panel';
const HINT = 'חיפוש ספק, תחום או ח.פ.';

/** True when a key press belongs to a field the user is typing in. */
export function typingIn(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/** `/` focuses the field, unless the user is already typing somewhere. */
function useSlashShortcut(field: RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
      if (typingIn(event.target) || !field.current) return;
      event.preventDefault();
      field.current.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [field]);
}

function SearchForm({
  inputRef,
  onDone,
}: {
  inputRef?: Ref<HTMLInputElement>;
  onDone?: () => void;
}) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = query.trim();
    if (!text) return;
    onDone?.();
    setQuery('');
    void navigate(`/catalog?${new URLSearchParams({ q: text }).toString()}`);
  };
  return (
    <form role="search" className={styles.searchForm} onSubmit={submit}>
      <Icon name="search" className={styles.icon} />
      <input
        ref={inputRef}
        type="search"
        dir="auto"
        aria-label="חיפוש מהיר של ספק"
        placeholder={HINT}
        enterKeyHint="search"
        value={query}
        onChange={(e) => {
          setQuery(e.currentTarget.value);
        }}
      />
    </form>
  );
}

/** The phone's button and the field it opens over the content; Escape or close returns. */
function PhoneSearch() {
  const field = useRef<HTMLInputElement>(null);
  const close = () => document.getElementById(PANEL_ID)?.hidePopover();
  return (
    <div className={styles.phoneSearch}>
      <IconButton icon="search" label="חיפוש מהיר" popoverTarget={PANEL_ID} />
      <div
        id={PANEL_ID}
        popover="auto"
        className={styles.searchPanel}
        onToggle={(event) => {
          if (event.newState === 'open') field.current?.focus();
        }}
      >
        <SearchForm inputRef={field} onDone={close} />
        <IconButton icon="close" label="סגירת החיפוש" onClick={close} />
      </div>
    </div>
  );
}

/** On the catalog the slot stays empty, since that screen has its own full search. */
export function QuickSearch({ hidden }: { hidden: boolean }) {
  const field = useRef<HTMLInputElement>(null);
  useSlashShortcut(field);
  if (hidden) return <div className={styles.search} data-slot="quick-search" />;
  return (
    <>
      <div className={styles.search} data-slot="quick-search">
        <SearchForm inputRef={field} />
      </div>
      <PhoneSearch />
    </>
  );
}
