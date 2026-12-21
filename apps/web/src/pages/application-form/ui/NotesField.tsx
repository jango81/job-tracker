import { useWatch } from 'react-hook-form';
import type { Control, UseFormRegister } from 'react-hook-form';
import { FormField } from '@/shared/ui';
import type { ApplicationFormValues } from '../model/application-form.schema';
import { notesCounterText } from '../model/notes-counter';

interface NotesFieldProps {
  control: Control<ApplicationFormValues>;
  register: UseFormRegister<ApplicationFormValues>;
  error?: string;
}

/**
 * The Notes textarea with its live counter. The counter subscribes to the value alone, so typing
 * re-renders this field and not the whole form.
 */
export function NotesField({ control, register, error }: NotesFieldProps) {
  const notes = useWatch({ control, name: 'notes' });

  return (
    <FormField label="Notes" hint={notesCounterText(notes)} error={error}>
      {(fieldProps) => (
        <textarea {...fieldProps} {...register('notes')} rows={4} />
      )}
    </FormField>
  );
}
