import { Injectable } from '@nestjs/common';
import { BIDI_CONTROL_CHARACTER_CLASS } from '../../common/validation/text-patterns.js';

/** Control characters except tab and line feed. The lookahead is linear: one character per match. */
const CONTROL_CHARACTER = /(?![\n\t])\p{Cc}/gu;

/** Bidirectional formatting characters, the same set that the API rejects in text fields. */
const BIDI_CHARACTER = new RegExp(`[${BIDI_CONTROL_CHARACTER_CLASS}]`, 'gu');

/** Removes what must not reach the model or a draft, without changing the rest of the text. */
@Injectable()
export class TextSanitizer {
  /**
   * Replaces control characters (except tab and line feed) with a space and removes bidi
   * formatting characters. Words on either side of a control character stay apart.
   *
   * @param text - Untrusted text.
   * @returns The text without control and bidi characters.
   */
  sanitize(text: string): string {
    return text.replace(CONTROL_CHARACTER, ' ').replace(BIDI_CHARACTER, '');
  }
}
