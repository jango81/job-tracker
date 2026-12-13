import { Moon, Sun, type LucideIcon } from 'lucide-react';
import { useId } from 'react';
import { useTheme, type ThemeChoice } from '@/shared/lib';
import styles from './AppearanceChoice.module.css';

interface ChoiceOption {
  value: ThemeChoice;
  label: string;
  icon?: LucideIcon;
}

const OPTIONS: readonly ChoiceOption[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'Auto' },
];

/**
 * The theme choice of the mobile menu: Light, Dark or Auto (follow the system). It shares its state
 * with the sidebar's ThemeToggle, so both change together.
 */
export function AppearanceChoice() {
  const { choice, setChoice } = useTheme();
  const headingId = useId();
  return (
    <div role="group" aria-labelledby={headingId} className={styles.group}>
      <span id={headingId} className={styles.heading}>
        Appearance
      </span>
      <div className={styles.segments}>
        {OPTIONS.map((option) => {
          const Icon = option.icon;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={choice === option.value}
              className={styles.segment}
              onClick={() => {
                setChoice(option.value);
              }}
            >
              {Icon ? <Icon size={16} aria-hidden="true" /> : null}
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
