import type { ComponentProps } from 'react';
import { Link } from 'react-router';
import type { ButtonVariant } from './Button';
import styles from './Button.module.css';

export type ButtonLinkProps = Omit<ComponentProps<typeof Link>, 'className'> & {
  variant?: ButtonVariant;
  className?: string;
};

/**
 * A router link that looks like a `Button`, for navigation. Actions stay `Button`s; a link never
 * submits or changes data.
 */
export function ButtonLink({
  variant = 'primary',
  className,
  children,
  ...rest
}: ButtonLinkProps) {
  return (
    <Link
      {...rest}
      data-variant={variant}
      className={className ? `${styles.button} ${className}` : styles.button}
    >
      {children}
    </Link>
  );
}
