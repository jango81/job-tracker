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
 * Finds elements a visitor does not see, so text hidden in a page cannot reach the
 * model. It knows the element, its attributes and its inline style. It does not evaluate
 * stylesheets, so it lowers the risk of prompt injection and does not remove it.
 */
@Injectable()
export class HiddenElementDetector {
  /**
   * @param name - Lowercase element name.
   * @param attributes - Attributes with lowercase names.
   * @returns `true` when the element and everything inside it must be dropped.
   */
  isHidden(
    name: string,
    attributes: Readonly<Record<string, string>>,
  ): boolean {
    return (
      DROPPED_ELEMENTS.has(name) ||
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
    const [value = ''] = declaration
      .slice(colon + 1)
      .toLowerCase()
      .split('!', 1);
    switch (property.trim().toLowerCase()) {
      case 'display':
        return value.trim() === 'none';
      case 'visibility':
        return ['hidden', 'collapse'].includes(value.trim());
      case 'opacity':
      case 'font-size':
        return Number.parseFloat(value) === 0;
      default:
        return false;
    }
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
