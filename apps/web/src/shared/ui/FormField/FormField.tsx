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
  /** Shown in the label's line, outside the `<label>`, so it is not part of the control's name. */
  labelAside?: ReactNode;
  /** Ids of further texts that describe the control, such as one in `labelAside` or `footer`. */
  describedBy?: string;
  /** Shown below the field's own messages. */
  footer?: ReactNode;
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
  labelAside,
  describedBy: extraDescribedBy,
  footer,
  children,
}: FormFieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy =
    [extraDescribedBy, hint ? hintId : null, error ? errorId : null]
      .filter(Boolean)
      .join(' ') || undefined;
  const labelElement = (
    <label htmlFor={id} className={styles.label}>
      {label}
      {required ? <span aria-hidden="true"> *</span> : null}
    </label>
  );

  return (
    <div className={styles.field}>
      {labelAside === undefined ? (
        labelElement
      ) : (
        <div className={styles.labelLine}>
          {labelElement}
          {labelAside}
        </div>
      )}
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
      {footer}
    </div>
  );
}
