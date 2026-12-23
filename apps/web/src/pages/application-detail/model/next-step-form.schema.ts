import { z } from 'zod';
import {
  checkNextStepDateTime,
  nextStepLabelSchema,
} from '@/entities/application';

/**
 * The values of the next step dialog. The label is shown only when a next step is added; the other
 * modes keep it at its empty default and do not send it.
 */
export interface NextStepFormValues {
  nextStepLabel: string;
  nextStepDate: string;
  nextStepTime: string;
}

const DATE_REQUIRED_MESSAGE = 'Choose a date.';

/**
 * The date is required in the dialog; the time is optional. The date and time rules are the form's own,
 * so a half-typed or impossible value gets the same message in both places.
 */
function checkRequiredDate(
  values: NextStepFormValues,
  ctx: z.RefinementCtx,
): void {
  if (values.nextStepDate === '') {
    ctx.addIssue({
      code: 'custom',
      path: ['nextStepDate'],
      message: DATE_REQUIRED_MESSAGE,
    });
    return;
  }
  checkNextStepDateTime(ctx, values.nextStepDate, values.nextStepTime, {
    date: 'nextStepDate',
    time: 'nextStepTime',
  });
}

/** Reschedule and Set date: a date and an optional time. The label is not checked here. */
export const rescheduleFormSchema = z
  .object({
    nextStepLabel: z.string(),
    nextStepDate: z.string(),
    nextStepTime: z.string(),
  })
  .superRefine(checkRequiredDate);

/** Add next step: the label is optional, and checked like the application's own next step label. */
export const addNextStepFormSchema = z
  .object({
    nextStepLabel: nextStepLabelSchema,
    nextStepDate: z.string(),
    nextStepTime: z.string(),
  })
  .superRefine(checkRequiredDate);
