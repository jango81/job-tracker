import { CircleAlert } from 'lucide-react';
import styles from './AuthAlert.module.css';

export interface AuthAlertProps {
  title: string;
  text?: string;
}

/** The form-level error. `role="alert"` makes a screen reader announce it when it appears. */
export function AuthAlert({ title, text }: AuthAlertProps) {
  return (
    <div role="alert" className={styles.alert}>
      <CircleAlert className={styles.icon} size={18} aria-hidden="true" />
      <div className={styles.body}>
        <strong className={styles.title}>{title}</strong>
        {text ? <span className={styles.text}>{text}</span> : null}
      </div>
    </div>
  );
}
