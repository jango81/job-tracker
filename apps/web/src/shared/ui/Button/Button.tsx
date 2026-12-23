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
  onClick,
  className,
  children,
  ref,
  'aria-disabled': callerDisabled,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      ref={ref}
      type={type}
      disabled={disabled}
      // While loading the button stays focusable (no native `disabled`), so
      // keyboard focus is not lost. The click is blocked here instead, and
      // preventDefault also cancels form submission (including Enter in a field).
      // A caller can keep the button focusable and say why it does nothing, as the dialog does for Cancel.
      aria-disabled={loading || callerDisabled || undefined}
      aria-busy={loading || undefined}
      onClick={(e) => {
        if (loading) {
          e.preventDefault();
          return;
        }
        onClick?.(e);
      }}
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
