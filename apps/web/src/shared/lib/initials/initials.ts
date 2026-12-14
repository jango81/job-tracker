const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

/**
 * Up to two initials for an avatar: the first letter or digit of the first two words
 * that have one, uppercased ("Lumo Health" -> "LH", "(Acme) Corp" -> "AC").
 * When no word has one ("🚀"), the first character of the text is used. Blank text gives "".
 */
export function getInitials(text: string): string {
  const trimmed = text.trim();
  if (trimmed === '') return '';

  const initials: string[] = [];
  for (const word of trimmed.split(/\s+/)) {
    const match = LETTER_OR_DIGIT.exec(word);
    if (match) initials.push(match[0].toUpperCase());
    if (initials.length === 2) break;
  }

  if (initials.length === 0) {
    // Destructuring a string yields code points, so a surrogate pair is never cut in half.
    const [firstCharacter = ''] = trimmed;
    return firstCharacter.toUpperCase();
  }
  return initials.join('');
}
