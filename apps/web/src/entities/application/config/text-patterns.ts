/**
 * Text patterns of the application fields. They mirror
 * `apps/api/src/common/validation/text-patterns.ts`; keep both in step.
 *
 * Bidirectional formatting characters (U+200E, U+200F, U+202A-U+202E, U+2066-U+2069) are
 * rejected because they reorder the text around them. Control characters (Unicode category `Cc`,
 * including NUL) are rejected because the database cannot store NUL and the other controls have
 * no place in a value.
 */

/** Single-line text: no control or bidirectional formatting characters. */
export const SINGLE_LINE_TEXT_PATTERN =
  /^[^\p{Cc}\u200E\u200F\u202A-\u202E\u2066-\u2069]*$/u;

/**
 * Multi-line text (notes): like the single-line pattern, but tab, line feed and carriage return
 * are allowed so that line breaks are kept.
 */
export const MULTI_LINE_TEXT_PATTERN =
  /^(?:[\t\n\r]|[^\p{Cc}\u200E\u200F\u202A-\u202E\u2066-\u2069])*$/u;
