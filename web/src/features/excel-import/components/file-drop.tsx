import { useState, type DragEvent, type ReactNode } from 'react';
import { Icon } from '../../../ui/icon.tsx';
import styles from './file-drop.module.css';

interface Props {
  /** The file field itself: it stays the way in for the keyboard, a phone and a screen reader. */
  children: ReactNode;
  onFile: (file: File) => void;
}

const holdsFiles = (event: DragEvent) => event.dataTransfer.types.includes('Files');

/** The file field with room around it to drop a file from the desktop (spec 6.1). */
export function FileDrop({ children, onFile }: Props) {
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState('');
  const drop = (event: DragEvent<HTMLDivElement>) => {
    if (!holdsFiles(event)) return;
    event.preventDefault();
    setOver(false);
    const { files } = event.dataTransfer;
    const [file] = files;
    if (!file || files.length > 1) {
      setProblem('אפשר לקלוט קובץ אחד בכל פעם.');
      return;
    }
    const input = event.currentTarget.querySelector<HTMLInputElement>('input[type="file"]');
    if (input) input.files = files;
    setProblem('');
    onFile(file);
  };
  return (
    <div
      className={styles.drop}
      data-over={over || undefined}
      onDragOver={(event) => {
        if (!holdsFiles(event)) return;
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={drop}
    >
      <p className={styles.invite}>
        <Icon name="sheet" />
        גוררים קובץ לכאן, או בוחרים מהמחשב
      </p>
      {children}
      <p className={styles.problem} aria-live="polite">
        {problem}
      </p>
    </div>
  );
}
