import { z } from 'zod';
import { fromDateTimeInputs } from '@/shared/lib';
import { APPLICATION_LIMITS } from '../config/application-limits';
import { SINGLE_LINE_TEXT_PATTERN } from '../config/text-patterns';
import { rejectHiddenCharacters } from './hidden-characters';

/** Any valid calendar date, used to check a time of day on its own. */
const TIME_CHECK_DATE = '2000-01-01';

/**
 * The next step label: trimmed, at most the API limit, and no hidden characters. A blank label is
 * valid, because the field is optional.
 */
export const nextStepLabelSchema = z
  .string()
  .trim()
  .max(
    APPLICATION_LIMITS.nextStepLabelMax,
    `Next step must be at most ${APPLICATION_LIMITS.nextStepLabelMax} characters.`,
  )
  .superRefine(rejectHiddenCharacters(SINGLE_LINE_TEXT_PATTERN));

/**
 * Adds the next step date and time issues to a parent object schema's refinement context. A blank
 * date with a time is an issue; so is a date or time that does not parse. A blank time means the
 * whole day. The caller passes the field names the issues are reported on.
 */
export function checkNextStepDateTime(
  ctx: z.RefinementCtx,
  date: string,
  time: string,
  paths: { date: string; time: string },
): void {
  if (date === '') {
    if (time !== '') {
      ctx.addIssue({
        code: 'custom',
        path: [paths.date],
        message: 'Choose a date for this time.',
      });
    }
  } else if (fromDateTimeInputs(date, '') === null) {
    ctx.addIssue({
      code: 'custom',
      path: [paths.date],
      message: 'Enter a full, valid date.',
    });
  }

  // The time is checked on a fixed date, because it is valid on its own only as a time of day.
  if (time !== '' && fromDateTimeInputs(TIME_CHECK_DATE, time) === null) {
    ctx.addIssue({
      code: 'custom',
      path: [paths.time],
      message: 'Enter a full, valid time, or clear it.',
    });
  }
}
