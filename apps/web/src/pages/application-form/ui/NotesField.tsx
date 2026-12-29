import { useWatch } from 'react-hook-form';
import type { Control, UseFormRegister } from 'react-hook-form';
import { notesCounterText } from '@/entities/application';
import { FormField, type FormFieldProps } from '@/shared/ui';
import type { ApplicationFormValues } from '../model/application-form.schema';

interface NotesFieldProps {
  control: Control<ApplicationFormValues>;
  register: UseFormRegister<ApplicationFormValues>;
  error?: string;
  /** The tag and notes of autofill. */
  autofill: Pick<FormFieldProps, 'labelAside' | 'describedBy' | 'footer'>;
  tinted: boolean;
  placeholder?: string;
  onEdit: () => void;
}

/**
 * The Notes textarea with its live counter. The counter subscribes to the value alone, so typing
 * re-renders this field and not the whole form.
 */
export function NotesField({
  control,
  register,
  error,
  autofill,
  tinted,
  placeholder,
  onEdit,
}: NotesFieldProps) {
  const notes = useWatch({ control, name: 'notes' });

  return (
    <FormField
      label="Notes"
      hint={notesCounterText(notes)}
      error={error}
      {...autofill}
    >
      {(fieldProps) => (
        <textarea
          {...fieldProps}
          {...register('notes', { onChange: onEdit })}
          rows={8}
          placeholder={placeholder}
          data-tinted={tinted || undefined}
        />
      )}
    </FormField>
  );
}
