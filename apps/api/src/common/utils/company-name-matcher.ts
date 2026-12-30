import { Injectable } from '@nestjs/common';
import { TextNormalizer } from './text-normalizer.js';

/**
 * Legal forms dropped from the end of a name, as normalised single words: `Acme Oy Ab` is `Acme`.
 * Dotted multi-word forms such as `B.V.` or `Sp. z o.o.` are not listed: the leading-words rule
 * already matches the bare name to them. Undotted spellings (`BV`) are listed.
 */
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

/**
 * Legal forms dropped from the start of a name. Only the two that Finnish and Swedish names put
 * first (`Oy Acme`, `AB Volvo`). Other forms stay, because `AG Insurance` is not `AS Insurance`.
 */
const LEADING_LEGAL_FORMS: ReadonlySet<string> = new Set(['oy', 'ab']);

/**
 * Longest name that is compared, in characters, as given. Normalising and comparing a name of
 * hundreds of thousands of characters blocks the event loop for seconds, and page text is
 * untrusted. A longer name is refused, not cut: a cut name could match by accident. Real company
 * names are far shorter.
 */
export const MAX_COMPARED_NAME_LENGTH = 200;

/**
 * Decides whether the employer named on a page is the company of a draft, so that a logo found
 * for the page may be used only when both names mean the same company. Two names match when,
 * without legal forms, they are equal or one is the leading words of the other: `Acme Oy` and
 * `Acme` match, `Acme Bank` and `Acme Foods` do not. The matcher knows nothing about drafts; the
 * caller passes the page name and the final draft company.
 */
@Injectable()
export class CompanyNameMatcher {
  /**
   * @param normalizer - Brings both names into the same comparable form.
   */
  constructor(private readonly normalizer: TextNormalizer) {}

  /**
   * @param pageName - The employer name found on the vacancy page.
   * @param draftName - The final company name of the draft.
   * @returns True when the names refer to the same company. False when either name is empty
   * once legal forms are dropped, or when either name is longer than `MAX_COMPARED_NAME_LENGTH`
   * characters (checked before any normalising).
   */
  matches(pageName: string, draftName: string): boolean {
    if (
      pageName.length > MAX_COMPARED_NAME_LENGTH ||
      draftName.length > MAX_COMPARED_NAME_LENGTH
    ) {
      return false;
    }
    const page = this.canonical(pageName);
    const draft = this.canonical(draftName);
    if (page === '' || draft === '') {
      return false;
    }
    return (
      page === draft ||
      page.startsWith(`${draft} `) ||
      draft.startsWith(`${page} `)
    );
  }

  /**
   * Drops one leading form and then the trailing forms. Only one leading form is dropped: a loop
   * over a long hostile name would be quadratic, and stacked leading forms are not a real pattern.
   * The last remaining word is never dropped, so a company whose whole name is a legal form (SAS)
   * still matches itself.
   *
   * @param name - A company name as given.
   * @returns The normalised name without its legal forms, as single-spaced words.
   */
  private canonical(name: string): string {
    const words = this.normalizer.normalize(name).split(' ');
    if (words.length > 1 && LEADING_LEGAL_FORMS.has(words[0] ?? '')) {
      words.shift();
    }
    while (words.length > 1 && TRAILING_LEGAL_FORMS.has(words.at(-1) ?? '')) {
      words.pop();
    }
    return words.join(' ');
  }
}
