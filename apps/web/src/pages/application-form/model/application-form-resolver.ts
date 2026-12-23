import { zodResolver } from '@hookform/resolvers/zod';
import type { Resolver } from 'react-hook-form';
import { readNativeInputValue } from '@/shared/lib';
import {
  applicationFormSchema,
  type ApplicationFormValues,
} from './application-form.schema';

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
    nextStepDate: readNativeInputValue(
      values.nextStepDate,
      options.fields.nextStepDate?.ref,
    ),
    nextStepTime: readNativeInputValue(
      values.nextStepTime,
      options.fields.nextStepTime?.ref,
    ),
  };
  return resolveWithZod(checked, context, options);
};
