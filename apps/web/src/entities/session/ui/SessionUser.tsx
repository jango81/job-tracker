import type { User } from '../api/session.schema';
import styles from './SessionUser.module.css';

export interface SessionUserProps {
  user: User;
}

/**
 * The signed-in account: an avatar with the first letter of the email, and the email.
 * A long email is truncated with an ellipsis; the full address is in the `title` tooltip.
 */
export function SessionUser({ user }: SessionUserProps) {
  return (
    <div className={styles.user}>
      <span className={styles.avatar} aria-hidden="true">
        {user.email.charAt(0).toUpperCase()}
      </span>
      <span className={styles.email} title={user.email}>
        {user.email}
      </span>
    </div>
  );
}
