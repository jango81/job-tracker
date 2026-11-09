/**
 * Unicode bidirectional formatting characters, as the body of a regular expression
 * character class (for the `u` flag): the marks LRM and RLM (U+200E, U+200F), the
 * embeddings and overrides LRE, RLE, PDF, LRO and RLO (U+202A-U+202E) and the isolates
 * LRI, RLI, FSI and PDI (U+2066-U+2069). They are invisible but reorder the text around
 * them, so a value such as `Acme‮gnp.exe` is displayed as `Acmeexe.png`. Other
 * format characters (category `Cf`) stay allowed: the zero-width joiner builds emoji
 * sequences and the soft hyphen is a legitimate hyphenation hint. Right-to-left text
 * itself (Arabic, Hebrew) needs none of these characters to display correctly.
 */
export const BIDI_CONTROL_CHARACTER_CLASS =
  '\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069';

/**
 * Single-line text without any control character (Unicode category `Cc`: C0 controls
 * including NUL, tab, line feed and carriage return, DEL and C1 controls) and without
 * bidirectional formatting characters ({@link BIDI_CONTROL_CHARACTER_CLASS}).
 * PostgreSQL rejects NUL in `varchar`, the other controls have no place in a one-line
 * value, and the bidi characters can disguise what a value says.
 */
export const SINGLE_LINE_TEXT_PATTERN = new RegExp(
  `^[^\\p{Cc}${BIDI_CONTROL_CHARACTER_CLASS}]*$`,
  'u',
);

/** Validation message for {@link SINGLE_LINE_TEXT_PATTERN}. */
export const SINGLE_LINE_TEXT_MESSAGE =
  '$property must not contain control characters or bidirectional formatting characters';

/**
 * Multi-line text: like {@link SINGLE_LINE_TEXT_PATTERN}, but tab, line feed and
 * carriage return are allowed, so `\n` and `\r\n` line breaks are kept. Bidirectional
 * formatting characters are rejected here too: free text is displayed next to the
 * other fields, and an unterminated override would reorder whatever follows it.
 */
export const MULTI_LINE_TEXT_PATTERN = new RegExp(
  `^(?:[\\t\\n\\r]|[^\\p{Cc}${BIDI_CONTROL_CHARACTER_CLASS}])*$`,
  'u',
);

/** Validation message for {@link MULTI_LINE_TEXT_PATTERN}. */
export const MULTI_LINE_TEXT_MESSAGE =
  '$property must not contain control characters other than tab and line breaks, or bidirectional formatting characters';
