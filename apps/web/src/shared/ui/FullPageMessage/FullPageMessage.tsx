import type { ReactNode } from 'react';
import styles from './FullPageMessage.module.css';

export interface FullPageMessageProps {
  title: string;
  text?: string;
  /** Actions below the text, such as a link back to a safe page. */
  children?: ReactNode;
}

/** A page-sized message for a state the whole page cannot show: an error or a missing page. */
export function FullPageMessage({
  title,
  text,
  children,
}: FullPageMessageProps) {
  return (
    <main className={styles.page}>
      <div className={styles.panel}>
        <h1 className={styles.title}>{title}</h1>
        {text !== undefined && <p className={styles.text}>{text}</p>}
        {children}
      </div>
    </main>
  );
}
