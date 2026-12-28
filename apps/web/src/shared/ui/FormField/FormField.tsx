import { useId } from 'react';
import type { ReactNode } from 'react';
import styles from './FormField.module.css';

/** Props the control must receive; spread them on the input, select or textarea. */
export type FormFieldControlProps = {
  id: string;
  'aria-invalid': true | undefined;
  'aria-describedby': string | undefined;
};

export type FormFieldProps = {
  /** The visible label. A node lets a part of it be styled, such as a muted "(optional)". */
  label: ReactNode;
  hint?: string;
  error?: string;
  /** Adds a visual asterisk to the label. Set `required` on the control itself. */
  required?: boolean;
  /** Renders the control, for example `(props) => <input {...props} {...register('company')} />`. */
  children: (controlProps: FormFieldControlProps) => ReactNode;
};

export function FormField({
  label,
  hint,
  error,
  required = false,
  children,
}: FormFieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy =
    [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') ||
    undefined;

  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
        {required ? <span aria-hidden="true"> *</span> : null}
      </label>
      {children({
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': describedBy,
      })}
      {hint ? (
        <p id={hintId} className={styles.hint}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className={styles.error}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
