// The frame of every guide screen (issue #504). React slides it to the next screen; the site's
// header and tabs around it stay still. slide.css has the motion.
import { ViewTransition, type ReactNode } from 'react';
import { GuideSource } from './guide-source.tsx';
import styles from './guide.module.css';
import './slide.css';

interface Props {
  children: ReactNode;
  /** One short line about the source, on the screens of the walk (issue #540). */
  brief?: boolean;
}

export function GuideFrame({ children, brief = false }: Props) {
  return (
    <ViewTransition name="guide-screen">
      <div className={styles.page}>
        {children}
        <GuideSource brief={brief} />
      </div>
    </ViewTransition>
  );
}
