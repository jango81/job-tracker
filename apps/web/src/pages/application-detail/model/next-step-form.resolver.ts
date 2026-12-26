import { zodResolver } from '@hookform/resolvers/zod';
import type { Resolver, ResolverOptions } from 'react-hook-form';
import { readNativeInputValue } from '@/shared/lib';
import {
  addNextStepFormSchema,
  rescheduleFormSchema,
  type NextStepFormValues,
} from './next-step-form.schema';

type DateTimeValues = Pick<NextStepFormValues, 'nextStepDate' | 'nextStepTime'>;

/**
 * The values the schema checks: a half-typed native date or time input reports `badInput`, so it gets a
 * malformed value and the usual message. The incoming values are not changed.
 */
function withNativeInputs<T extends DateTimeValues>(
  values: T,
  options: ResolverOptions<T>,
): T {
  return {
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
}

const resolveReschedule = zodResolver(rescheduleFormSchema);
const resolveAddNextStep = zodResolver(addNextStepFormSchema);

/** The resolver of Reschedule and Set date. */
export const rescheduleResolver: Resolver<NextStepFormValues> = (
  values,
  context,
  options,
) => resolveReschedule(withNativeInputs(values, options), context, options);

/** The resolver of Add next step. */
export const addNextStepResolver: Resolver<NextStepFormValues> = (
  values,
  context,
  options,
) => resolveAddNextStep(withNativeInputs(values, options), context, options);
