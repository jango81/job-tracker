import { z } from 'zod';
import {
  APPLICATION_LIMITS,
  APPLICATION_STATUSES,
  checkNextStepDateTime,
  nextStepLabelSchema,
  notesSchema,
  rejectHiddenCharacters,
  SINGLE_LINE_TEXT_PATTERN,
  webLinkProblem,
} from '@/entities/application';

/**
 * The application form values. Every input's field is a string in the form; the rules below are the
 * client's copy of the API rules (lengths, link format, hidden characters). Trimmed fields are
 * trimmed here, so the submitted values are trimmed. Notes are not trimmed: they are sent as typed.
 * The date and time rules are checked on the whole object below, because a time needs its date.
 * A half-typed native input reaches this schema as a malformed value (see
 * `application-form-resolver.ts`), so it gets the same messages as a typed one.
 */
export const applicationFormSchema = z
  .object({
    company: z
      .string()
      .trim()
      .min(1, 'Enter the company name.')
      .max(
        APPLICATION_LIMITS.companyMax,
        `Company must be at most ${APPLICATION_LIMITS.companyMax} characters.`,
      )
      .superRefine(rejectHiddenCharacters(SINGLE_LINE_TEXT_PATTERN)),
    role: z
      .string()
      .trim()
      .min(1, 'Enter the role title.')
      .max(
        APPLICATION_LIMITS.roleMax,
        `Role must be at most ${APPLICATION_LIMITS.roleMax} characters.`,
      )
      .superRefine(rejectHiddenCharacters(SINGLE_LINE_TEXT_PATTERN)),
    vacancyUrl: z
      .string()
      .trim()
      .max(
        APPLICATION_LIMITS.vacancyUrlMax,
        `Link must be at most ${APPLICATION_LIMITS.vacancyUrlMax} characters.`,
      )
      .superRefine((value, ctx) => {
        // A blank link is valid: the field is optional.
        if (value === '') {
          return;
        }
        const message = webLinkProblem(value);
        if (message) {
          ctx.addIssue({ code: 'custom', message });
        }
      }),
    stage: z.enum(APPLICATION_STATUSES),
    nextStepLabel: nextStepLabelSchema,
    nextStepDate: z.string(),
    nextStepTime: z.string(),
    notes: notesSchema,
    // No input: autofill sets it and the preview removes it.
    logoKey: z.string().nullable(),
  })
  .superRefine((values, ctx) => {
    checkNextStepDateTime(ctx, values.nextStepDate, values.nextStepTime, {
      date: 'nextStepDate',
      time: 'nextStepTime',
    });
  });

export type ApplicationFormValues = z.infer<typeof applicationFormSchema>;
