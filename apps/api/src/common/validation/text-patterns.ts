/**
 * Single-line text without any control character (Unicode category `Cc`: C0 controls
 * including NUL, tab, line feed and carriage return, DEL and C1 controls). PostgreSQL
 * rejects NUL in `varchar`, and the other controls have no place in a one-line value.
 */
export const SINGLE_LINE_TEXT_PATTERN = /^\P{Cc}*$/u;

/** Validation message for {@link SINGLE_LINE_TEXT_PATTERN}. */
export const SINGLE_LINE_TEXT_MESSAGE =
  '$property must not contain control characters';

/**
 * Multi-line text: like {@link SINGLE_LINE_TEXT_PATTERN}, but tab, line feed and
 * carriage return are allowed, so `\n` and `\r\n` line breaks are kept.
 */
export const MULTI_LINE_TEXT_PATTERN = /^(?:\P{Cc}|[\t\n\r])*$/u;

/** Validation message for {@link MULTI_LINE_TEXT_PATTERN}. */
export const MULTI_LINE_TEXT_MESSAGE =
  '$property must not contain control characters other than tab and line breaks';
