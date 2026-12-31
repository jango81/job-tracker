import { Injectable } from '@nestjs/common';
import type { CompanyName } from '../interfaces/company-name.interface.js';
import { TextNormalizer } from '../text-normalizer.js';

/** Legal forms as `TextNormalizer` writes them: `A/S` is `a s`, `OÜ` is `ou`. */
const END_FORMS: ReadonlySet<string> = new Set([
  'a g',
  'a s',
  'ab',
  'ag',
  'aps',
  'as',
  'b v',
  'bv',
  'corp',
  'corporation',
  'd o o',
  'doo',
  'gmbh',
  'gmbh co kg',
  'hb',
  'inc',
  'incorporated',
  'kb',
  'kft',
  'kg',
  'ky',
  'limited',
  'llc',
  'llp',
  'ltd',
  'n v',
  'nv',
  'ou',
  'oy',
  'oyj',
  'plc',
  'pty',
  's a',
  's a r l',
  's a s',
  's p a',
  's r l',
  's r o',
  'sa',
  'sarl',
  'sas',
  'sp z o o',
  'spa',
  'srl',
  'sro',
]);

/**
 * The forms that are written before a name. The others are dropped only at the end: at the
 * start they are usually a part of the name, such as "SAS" or "AG" in a longer one.
 */
const START_FORMS: ReadonlySet<string> = new Set([
  'a s',
  'ab',
  'gmbh',
  'ou',
  'oy',
]);

/**
 * Longest part of a raw name that is read. The name of a `JobPosting` is unbounded, and
 * normalisation can make a text many times longer.
 */
const MAX_NAME_LENGTH = 300;

/** Numbers of words in a legal form, longest first, so that `gmbh co kg` wins over `kg`. */
const FORM_SIZES = [4, 3, 2, 1] as const;

/** Shorter names are too common in URLs, for example as country or language codes. */
const MIN_URL_NAME_LENGTH = 3;

/** Compares company names with each other and with texts of a page. */
@Injectable()
export class CompanyNameMatcher {
  constructor(private readonly normalizer: TextNormalizer) {}

  /**
   * Reads the first 300 characters of a name. See {@link CompanyNameMatcher.parseNormalized}.
   *
   * @param value - Untrusted name.
   * @returns The name, or `null` when it is missing or nothing is left after normalisation.
   */
  parse(value: string | null): CompanyName | null {
    return this.parseNormalized(
      this.normalizer.normalize((value ?? '').slice(0, MAX_NAME_LENGTH)),
    );
  }

  /**
   * Drops legal forms at the end and then those written first at the start, always keeping
   * one word. Linear.
   *
   * @param full - A name as `TextNormalizer` writes it, already limited in length.
   * @returns The name, or `null` when the text is empty.
   */
  parseNormalized(full: string): CompanyName | null {
    if (full === '') {
      return null;
    }
    const words = full.split(' ');
    const end = this.findEnd(words);
    const start = this.findStart(words, end);
    return { core: words.slice(start, end).join(' '), full };
  }

  /**
   * @param text - A text as `TextNormalizer` writes it.
   * @returns Whether the text holds the name as whole words: the name without legal forms,
   * or the name written as one word, with or without them.
   */
  isNamedIn(name: CompanyName, text: string): boolean {
    const haystack = ` ${text} `;
    return [name.core, this.join(name.core), this.join(name.full)].some(
      (needle) => haystack.includes(` ${needle} `),
    );
  }

  /** @returns Whether both names stand for one company, whatever their legal forms. */
  isSameCompany(name: CompanyName, other: CompanyName): boolean {
    return (
      name.core === other.core || this.join(name.core) === this.join(other.core)
    );
  }

  /** @returns Whether the name is long enough to be searched for in a URL. */
  canMatchUrl(name: CompanyName): boolean {
    return this.join(name.core).length >= MIN_URL_NAME_LENGTH;
  }

  /** @returns Where the legal forms at the end begin; at least one word is before them. */
  private findEnd(words: readonly string[]): number {
    let end = words.length;
    for (;;) {
      const size = FORM_SIZES.find(
        (count) =>
          count < end && END_FORMS.has(words.slice(end - count, end).join(' ')),
      );
      if (size === undefined) {
        return end;
      }
      end -= size;
    }
  }

  /** @returns Where the name begins after the legal forms at the start; always before `end`. */
  private findStart(words: readonly string[], end: number): number {
    let start = 0;
    for (;;) {
      const size = FORM_SIZES.find(
        (count) =>
          start + count < end &&
          START_FORMS.has(words.slice(start, start + count).join(' ')),
      );
      if (size === undefined) {
        return start;
      }
      start += size;
    }
  }

  private join(words: string): string {
    return words.replaceAll(' ', '');
  }
}
