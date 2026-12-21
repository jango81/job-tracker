import { z } from 'zod';
import {
  APPLICATION_LIMITS,
  APPLICATION_STATUSES,
  MULTI_LINE_TEXT_PATTERN,
  SINGLE_LINE_TEXT_PATTERN,
} from '@/entities/application';

const HIDDEN_CHARACTERS_MESSAGE =
  'This text has hidden characters that cannot be saved. Remove them or type it again.';

/** Adds the hidden-character issue when the value does not match the text pattern. */
function rejectHiddenCharacters(pattern: RegExp) {
  return (value: string, ctx: z.RefinementCtx) => {
    if (!pattern.test(value)) {
      ctx.addIssue({ code: 'custom', message: HIDDEN_CHARACTERS_MESSAGE });
    }
  };
}

/**
 * The first rule a non-empty vacancy link breaks, in the order the user can fix them. The link
 * rules mirror the API's `WEB_LINK_PROTOCOLS` check and its link validation.
 */
function vacancyUrlProblem(value: string): string | undefined {
  if (!/^https?:\/\/\S/i.test(value)) {
    return 'Enter a full link that starts with https://';
  }
  if (!/^[^\s<>]*$/.test(value)) {
    return 'Remove the spaces and the < > characters from the link.';
  }
  if (/^https?:\/\/[^/?#]*@/i.test(value)) {
    return 'Remove the user name and password from the link.';
  }
  return SINGLE_LINE_TEXT_PATTERN.test(value)
    ? undefined
    : HIDDEN_CHARACTERS_MESSAGE;
}

/**
 * The application form values. Every field is a string in the form; the rules below are the
 * client's copy of the API rules (lengths, link format, hidden characters). Trimmed fields are
 * trimmed here, so the submitted values are trimmed. Notes are not trimmed: they are sent as typed.
 * The date and time rules come with the next validation step.
 */
export const applicationFormSchema = z.object({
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
      const message = vacancyUrlProblem(value);
      if (message) {
        ctx.addIssue({ code: 'custom', message });
      }
    }),
  stage: z.enum(APPLICATION_STATUSES),
  nextStepLabel: z
    .string()
    .trim()
    .max(
      APPLICATION_LIMITS.nextStepLabelMax,
      `Next step must be at most ${APPLICATION_LIMITS.nextStepLabelMax} characters.`,
    )
    .superRefine(rejectHiddenCharacters(SINGLE_LINE_TEXT_PATTERN)),
  nextStepDate: z.string(),
  nextStepTime: z.string(),
  notes: z
    .string()
    .max(
      APPLICATION_LIMITS.notesMax,
      `Notes must be at most ${APPLICATION_LIMITS.notesMax} characters.`,
    )
    .superRefine(rejectHiddenCharacters(MULTI_LINE_TEXT_PATTERN)),
});

export type ApplicationFormValues = z.infer<typeof applicationFormSchema>;
