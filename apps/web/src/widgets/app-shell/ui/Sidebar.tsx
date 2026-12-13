import { SessionUser, type User } from '@/entities/session';
import { SignOutButton } from '@/features/auth';
import { ThemeToggle } from '@/shared/ui';
import { BrandMark } from './BrandMark';
import { SidebarNav } from './SidebarNav';
import styles from './Sidebar.module.css';

export interface SidebarProps {
  user: User;
}

/** The desktop sidebar: the brand, the main navigation, and the account at the bottom. */
export function Sidebar({ user }: SidebarProps) {
  return (
    <aside className={styles.sidebar}>
      <div className={styles.brand}>
        <BrandMark />
        <span className={styles.name}>Job Tracker</span>
      </div>
      <SidebarNav />
      <div className={styles.account}>
        <SessionUser user={user} />
        <div className={styles.actions}>
          <ThemeToggle />
          <SignOutButton />
        </div>
      </div>
    </aside>
  );
}
