import type { ReactNode } from 'react';
import styles from './ApplicationFormLayout.module.css';

export interface ApplicationFormLayoutProps {
  children: ReactNode;
}

/** The frame of the form page inside the app shell: it limits the width and centers the page. */
export function ApplicationFormLayout({
  children,
}: ApplicationFormLayoutProps) {
  return <div className={styles.layout}>{children}</div>;
}
