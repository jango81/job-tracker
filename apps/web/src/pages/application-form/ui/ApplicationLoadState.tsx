import type { ReactNode } from 'react';
import styles from './ApplicationLoadState.module.css';

export interface ApplicationLoadStateProps {
  title: string;
  text: string;
  /** The way forward: a link back to the board, or a Try again button. */
  children: ReactNode;
}

/**
 * The page content for an edit page that cannot show its application. It has its own heading,
 * because there is no form header above it; it stays inside the app shell.
 */
export function ApplicationLoadState({
  title,
  text,
  children,
}: ApplicationLoadStateProps) {
  return (
    <section className={styles.panel}>
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.text}>{text}</p>
      <div className={styles.actions}>{children}</div>
    </section>
  );
}
