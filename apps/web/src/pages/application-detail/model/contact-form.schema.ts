import { z } from 'zod';
import {
  CONTACT_LIMITS,
  MULTI_LINE_TEXT_PATTERN,
  rejectHiddenCharacters,
  SINGLE_LINE_TEXT_PATTERN,
  webLinkProblem,
} from '@/entities/application';

/**
 * The characters an email address may use. It mirrors the API's `emailPattern`: no whitespace, quotes,
 * angle brackets, backslashes, commas, semicolons, colons, parentheses, square brackets, control or
 * bidirectional formatting characters.
 */
const EMAIL_CHARACTERS_PATTERN =
  /^[^\s"<>\\,;:()[\]\p{Cc}\u200E\u200F\u202A-\u202E\u2066-\u2069]+$/u;

/** A loose shape: text, one `@`, text, a dot and text. The API's email check decides the rest. */
const EMAIL_SHAPE_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** The API's phone pattern: at least one digit, digits with spaces, brackets, dots and hyphens, and a leading `+`. */
const PHONE_PATTERN = /^\+?(?=.*\d)[0-9 ().-]+$/;

const EMAIL_CHARACTERS_MESSAGE =
  'The email address must not contain spaces, quotes, angle brackets, commas, semicolons, colons, brackets or hidden characters.';
const EMAIL_SHAPE_MESSAGE = 'Enter an email address like name@company.com.';
const PHONE_MESSAGE =
  'Enter a phone number with digits, spaces, brackets, dots or hyphens, and an optional leading +.';

/** The first rule a non-empty email breaks, or undefined when it is valid. */
function emailProblem(value: string): string | undefined {
  if (!EMAIL_CHARACTERS_PATTERN.test(value)) return EMAIL_CHARACTERS_MESSAGE;
  if (!EMAIL_SHAPE_PATTERN.test(value)) return EMAIL_SHAPE_MESSAGE;
  return undefined;
}

/**
 * The contact form: one draft per field, checked with the rules of the API. Trimmed fields are trimmed
 * here; a blank optional field is valid and becomes `null` in the request body. The note is not
 * trimmed: it is sent as typed.
 */
export const contactFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Enter a name.')
    .max(
      CONTACT_LIMITS.nameMax,
      `Name must be at most ${CONTACT_LIMITS.nameMax} characters.`,
    )
    .superRefine(rejectHiddenCharacters(SINGLE_LINE_TEXT_PATTERN)),
  email: z
    .string()
    .trim()
    .max(
      CONTACT_LIMITS.emailMax,
      `Email must be at most ${CONTACT_LIMITS.emailMax} characters.`,
    )
    .superRefine((value, ctx) => {
      if (value === '') return;
      const message = emailProblem(value);
      if (message) ctx.addIssue({ code: 'custom', message });
    }),
  phone: z
    .string()
    .trim()
    .max(
      CONTACT_LIMITS.phoneMax,
      `Phone must be at most ${CONTACT_LIMITS.phoneMax} characters.`,
    )
    .superRefine((value, ctx) => {
      if (value === '' || PHONE_PATTERN.test(value)) return;
      ctx.addIssue({ code: 'custom', message: PHONE_MESSAGE });
    }),
  profileUrl: z
    .string()
    .trim()
    .max(
      CONTACT_LIMITS.profileUrlMax,
      `Link must be at most ${CONTACT_LIMITS.profileUrlMax} characters.`,
    )
    .superRefine((value, ctx) => {
      if (value === '') return;
      const message = webLinkProblem(value);
      if (message) ctx.addIssue({ code: 'custom', message });
    }),
  note: z
    .string()
    .max(
      CONTACT_LIMITS.noteMax,
      `Note must be at most ${CONTACT_LIMITS.noteMax} characters.`,
    )
    .superRefine(rejectHiddenCharacters(MULTI_LINE_TEXT_PATTERN)),
});

export type ContactFormValues = z.infer<typeof contactFormSchema>;
