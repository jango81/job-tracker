import { zodResolver } from '@hookform/resolvers/zod';
import type { Resolver } from 'react-hook-form';
import {
  applicationFormSchema,
  type ApplicationFormValues,
} from './application-form.schema';

/**
 * A value that no date or time accepts. It stands in for a half-typed native input, so the schema
 * reports it with its usual malformed-value message.
 */
const MALFORMED_VALUE = 'incomplete';

/**
 * A native date or time input that holds half a value (a day typed, the month not) reports an
 * empty value and `badInput`. The schema cannot see that state, so it gets a malformed value.
 */
function hasBadInput(ref: unknown): boolean {
  return ref instanceof HTMLInputElement && ref.validity.badInput;
}

const resolveWithZod = zodResolver(applicationFormSchema);

/**
 * The zod resolver of the application form, with half-typed date and time inputs reported as
 * malformed. The incoming values are not changed; only the copy the schema checks is.
 */
export const applicationFormResolver: Resolver<ApplicationFormValues> = (
  values,
  context,
  options,
) => {
  const checked: ApplicationFormValues = {
    ...values,
    nextStepDate: hasBadInput(options.fields.nextStepDate?.ref)
      ? MALFORMED_VALUE
      : values.nextStepDate,
    nextStepTime: hasBadInput(options.fields.nextStepTime?.ref)
      ? MALFORMED_VALUE
      : values.nextStepTime,
  };
  return resolveWithZod(checked, context, options);
};
