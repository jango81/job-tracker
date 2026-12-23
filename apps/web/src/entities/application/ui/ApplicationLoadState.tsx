import type { ReactNode, Ref } from 'react';
import styles from './ApplicationLoadState.module.css';

export interface ApplicationLoadStateProps {
  /** The heading takes the focus when a page moves it there; the heading is then focusable. */
  headingRef?: Ref<HTMLHeadingElement>;
  title: string;
  text: string;
  /** The way forward: a link back to the board, or a Try again button. */
  children: ReactNode;
}

/**
 * The page content for a page that cannot show its application. It has its own heading,
 * because there is no form header above it; it stays inside the app shell.
 */
export function ApplicationLoadState({
  headingRef,
  title,
  text,
  children,
}: ApplicationLoadStateProps) {
  return (
    <section className={styles.panel}>
      <h1
        ref={headingRef}
        tabIndex={headingRef ? -1 : undefined}
        className={styles.title}
      >
        {title}
      </h1>
      <p className={styles.text}>{text}</p>
      <div className={styles.actions}>{children}</div>
    </section>
  );
}
