import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/shared/lib';
import styles from './ThemeToggle.module.css';

/** Icon-only button that switches between the light and the dark theme. */
export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const Icon = theme === 'dark' ? Sun : Moon;

  return (
    <button
      type="button"
      className={styles.toggle}
      aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
      onClick={toggleTheme}
    >
      <Icon size={18} aria-hidden="true" />
    </button>
  );
}
