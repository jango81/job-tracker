import { Loader2 } from 'lucide-react';
import type { ButtonHTMLAttributes, Ref } from 'react';
import styles from './Button.module.css';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  /** Shows a spinner and blocks clicks while an action is running. */
  loading?: boolean;
  ref?: Ref<HTMLButtonElement>;
};

export function Button({
  variant = 'primary',
  loading = false,
  type = 'button',
  disabled,
  className,
  children,
  ref,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      ref={ref}
      type={type}
      // The native `disabled` blocks the click, also while loading.
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      data-variant={variant}
      className={className ? `${styles.button} ${className}` : styles.button}
    >
      {loading ? (
        <Loader2 className={styles.spinner} size={16} aria-hidden="true" />
      ) : null}
      {children}
    </button>
  );
}
