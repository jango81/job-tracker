import { X } from 'lucide-react';
import styles from './AccountHeader.module.css';

export interface AccountHeaderProps {
  email: string;
  onClose: () => void;
}

/**
 * The top of the mobile menu: the avatar with the first letter of the email, the email (it ends
 * with an ellipsis when long), and the button that closes the menu. The API has no display name.
 */
export function AccountHeader({ email, onClose }: AccountHeaderProps) {
  return (
    <div className={styles.header}>
      <span className={styles.avatar} aria-hidden="true">
        {email.charAt(0).toUpperCase()}
      </span>
      <span className={styles.email}>{email}</span>
      <button
        type="button"
        className={styles.close}
        aria-label="Close menu"
        onClick={onClose}
      >
        <X size={18} aria-hidden="true" />
      </button>
    </div>
  );
}
