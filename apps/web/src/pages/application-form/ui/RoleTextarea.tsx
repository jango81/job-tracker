import { useEffect, useLayoutEffect, useRef } from 'react';
import type { KeyboardEvent, TextareaHTMLAttributes } from 'react';
import { useWatch } from 'react-hook-form';
import type { Control, UseFormRegisterReturn } from 'react-hook-form';
import type { ApplicationFormValues } from '../model/application-form.schema';
import styles from './RoleTextarea.module.css';

type RoleTextareaProps = Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  'onChange' | 'onBlur' | 'name'
> & {
  control: Control<ApplicationFormValues>;
  registration: UseFormRegisterReturn<'role'>;
  'data-tinted'?: boolean;
};

function fit(textarea: HTMLTextAreaElement | null) {
  if (!textarea) return;
  textarea.style.height = 'auto';
  // The border is not part of the scroll height.
  const border = textarea.offsetHeight - textarea.clientHeight;
  if (textarea.scrollHeight > 0) {
    textarea.style.height = `${textarea.scrollHeight + border}px`;
  }
}

/**
 * The role as a textarea that grows with its text, so a long title wraps instead of being cut off.
 * The value stays one line: Enter does nothing, and a pasted line break becomes a space.
 */
export function RoleTextarea({
  control,
  registration,
  ...props
}: RoleTextareaProps) {
  // Also covers a value written by code, such as by autofill.
  useWatch({ control, name: 'role' });
  const element = useRef<HTMLTextAreaElement | null>(null);

  // After every render: it renders again when the role changes.
  useLayoutEffect(() => fit(element.current));
  // A narrower window wraps the text differently.
  useEffect(() => {
    const onResize = () => fit(element.current);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter') event.preventDefault();
  }

  return (
    <textarea
      {...props}
      {...registration}
      ref={(node) => {
        element.current = node;
        registration.ref(node);
      }}
      rows={1}
      className={styles.role}
      onKeyDown={onKeyDown}
      onChange={(event) => {
        const { value } = event.target;
        if (/[\r\n]/.test(value)) {
          event.target.value = value.replace(/[\r\n]+/g, ' ');
        }
        void registration.onChange(event);
      }}
    />
  );
}
