import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { LogoDots } from './logo-dots.tsx';
import styles from './not-found-screen.module.css';

interface Props {
  title: string;
  text: string;
  actions: ReactNode;
  /** The address that was opened; shown left-to-right inside the right-to-left page. */
  path?: string;
}

/** A "not found" screen with no knowledge of who looks at it. The heading takes focus once. */
export function NotFoundScreen({ title, text, actions, path }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <section className={styles.screen}>
      <LogoDots dropped />
      <h1 ref={heading} tabIndex={-1}>
        {title}
      </h1>
      <p>{text}</p>
      {path === undefined ? null : (
        <p className={styles.path}>
          <bdi dir="ltr">{path}</bdi>
        </p>
      )}
      <div className={styles.actions}>{actions}</div>
    </section>
  );
}
