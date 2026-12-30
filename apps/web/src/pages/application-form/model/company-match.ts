/**
 * Whether two company names name the same company. A mirror of the API's `CompanyNameMatcher`
 * (`apps/api/src/common/utils/company-name-matcher.ts`) with its `TextNormalizer`
 * (`apps/api/src/common/utils/text-normalizer.ts`). The API decides on save whether a logo stays;
 * the form uses the same rule to show a logo only while the Company field names the logo's company.
 * The cases in `company-match.test.ts` are the API's `company-name-matcher.spec.ts` cases: change
 * both sides together.
 */

const COMBINING_MARK = /\p{M}+/gu;
const SEPARATOR_RUN = /[\p{P}\p{S}\s]+/gu;

/** Dropped from the end of a name, as normalised single words (`Acme Oy Ab` is `Acme`). */
const TRAILING_LEGAL_FORMS: ReadonlySet<string> = new Set([
  'oy',
  'oyj',
  'ab',
  'as',
  'ou',
  'ltd',
  'limited',
  'inc',
  'llc',
  'corp',
  'corporation',
  'plc',
  'gmbh',
  'ag',
  'kg',
  'bv',
  'sas',
  'srl',
]);

/** Dropped from the start of a name: only the two that Finnish and Swedish names put first. */
const LEADING_LEGAL_FORMS: ReadonlySet<string> = new Set(['oy', 'ab']);

/** Longest name compared, in characters. A longer name never matches (it is not cut). */
const MAX_COMPARED_NAME_LENGTH = 200;

/** Lowercase, without diacritics, with punctuation and whitespace collapsed to single spaces. */
function normalize(value: string): string {
  return value
    .replace(COMBINING_MARK, '')
    .normalize('NFKD')
    .replace(COMBINING_MARK, '')
    .toLowerCase()
    .replace(SEPARATOR_RUN, ' ')
    .trim();
}

/** The normalised name without its legal forms: one leading form, then the trailing ones. */
function canonical(name: string): string {
  const words = normalize(name).split(' ');
  if (words.length > 1 && LEADING_LEGAL_FORMS.has(words[0] ?? '')) {
    words.shift();
  }
  while (words.length > 1 && TRAILING_LEGAL_FORMS.has(words.at(-1) ?? '')) {
    words.pop();
  }
  return words.join(' ');
}

/**
 * True when the names are equal without legal forms, or one is the leading words of the other.
 * An empty name, or one longer than the limit, never matches.
 */
export function companyMatches(first: string, second: string): boolean {
  if (
    first.length > MAX_COMPARED_NAME_LENGTH ||
    second.length > MAX_COMPARED_NAME_LENGTH
  ) {
    return false;
  }
  const a = canonical(first);
  const b = canonical(second);
  if (a === '' || b === '') return false;
  return a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `);
}
