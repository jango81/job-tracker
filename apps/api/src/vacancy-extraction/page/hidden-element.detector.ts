import { Injectable } from '@nestjs/common';

/** Elements whose content is code, a fallback, a form value or an embedded document. */
const DROPPED_ELEMENTS: ReadonlySet<string> = new Set([
  'applet',
  'audio',
  'canvas',
  'datalist',
  'embed',
  'iframe',
  'math',
  'noembed',
  'noframes',
  'noscript',
  'object',
  'script',
  'select',
  'style',
  'svg',
  'template',
  'textarea',
  'video',
]);

/**
 * Elements that hold the whole page. Anti-flicker scripts hide them until JavaScript has
 * run. Hiding the entire page gains an attacker nothing, so this is not a trick to catch.
 */
const ROOT_ELEMENTS: ReadonlySet<string> = new Set(['html', 'body']);

/** A CSS escape: up to six hex digits with one space after them, or any character. */
const CSS_ESCAPE = /\\(?:([\da-f]{1,6})\s?|(.))/gisu;
const MAX_CODE_POINT = 0x10ffff;

/**
 * Finds elements a visitor does not see, so text hidden in a page cannot reach the
 * model. It knows the element, its attributes and its inline style. It does not evaluate
 * stylesheets, so it lowers the risk of prompt injection and does not remove it.
 *
 * It sees the page as it is before JavaScript runs. Content that a script reveals later
 * (a fade-in from `opacity: 0`, streamed React markup in a `hidden` element) is lost.
 */
@Injectable()
export class HiddenElementDetector {
  /**
   * @param name - Lowercase element name.
   * @returns `true` when the content of such an element is never page content.
   */
  isDropped(name: string): boolean {
    return DROPPED_ELEMENTS.has(name);
  }

  /**
   * @param name - Lowercase element name.
   * @param attributes - Attributes with lowercase names.
   * @returns `true` when the attributes or the inline style hide the element with
   * everything inside it. Always `false` for `html` and `body`.
   */
  isHidden(
    name: string,
    attributes: Readonly<Record<string, string>>,
  ): boolean {
    if (ROOT_ELEMENTS.has(name)) {
      return false;
    }
    return (
      Object.hasOwn(attributes, 'hidden') ||
      attributes['aria-hidden']?.trim().toLowerCase() === 'true' ||
      (name === 'dialog' && !Object.hasOwn(attributes, 'open')) ||
      this.isHiddenByStyle(attributes['style'] ?? '')
    );
  }

  private isHiddenByStyle(style: string): boolean {
    return this.removeComments(style)
      .split(';')
      .some((declaration) => this.isHidingDeclaration(declaration));
  }

  private isHidingDeclaration(declaration: string): boolean {
    const colon = declaration.indexOf(':');
    const property = declaration.slice(0, Math.max(colon, 0));
    const [rawValue = ''] = declaration.slice(colon + 1).split('!', 1);
    const value = this.normalize(rawValue);
    switch (this.normalize(property)) {
      case 'display':
        return value === 'none';
      case 'visibility':
        return ['hidden', 'collapse'].includes(value);
      case 'opacity':
      case 'font-size':
        return Number.parseFloat(value) === 0;
      default:
        return false;
    }
  }

  /** Decodes CSS escapes. It runs after the split, so a decoded `;` or `:` never separates. */
  private normalize(css: string): string {
    return css
      .replaceAll(CSS_ESCAPE, (_escape, hex?: string, character?: string) =>
        hex === undefined ? (character ?? '') : this.decodeHex(hex),
      )
      .trim()
      .toLowerCase();
  }

  private decodeHex(hex: string): string {
    const codePoint = Number.parseInt(hex, 16);
    return codePoint > MAX_CODE_POINT
      ? '\uFFFD'
      : String.fromCodePoint(codePoint);
  }

  /** Not a regex: many unterminated comments would make one quadratic. */
  private removeComments(style: string): string {
    const parts: string[] = [];
    let position = 0;
    for (;;) {
      const start = style.indexOf('/*', position);
      if (start === -1) {
        parts.push(style.slice(position));
        break;
      }
      parts.push(style.slice(position, start));
      const end = style.indexOf('*/', start + 2);
      if (end === -1) {
        break;
      }
      position = end + 2;
    }
    return parts.join('');
  }
}
