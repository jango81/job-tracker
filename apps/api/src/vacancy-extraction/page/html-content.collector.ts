import type { Handler } from 'htmlparser2';
import type { PageImage } from '../interfaces/page-image.interface.js';
import { PageFailureReason } from './enums/page-failure-reason.enum.js';
import { PageLoadError } from './exceptions/page-load.error.js';
import type { HiddenElementDetector } from './hidden-element.detector.js';
import type { HtmlContent } from './interfaces/html-content.interface.js';
import { ImageValueReader } from './image-value.reader.js';
import { PAGE_IMAGE_LIMITS } from './page.constants.js';
import { VisibleTextBuffer } from './visible-text.buffer.js';

/** Elements that start and end a line. */
const BLOCK_ELEMENTS: ReadonlySet<string> = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'body',
  'br',
  'button',
  'caption',
  'dd',
  'details',
  'dialog',
  'div',
  'dl',
  'dt',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'form',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hr',
  'legend',
  'li',
  'main',
  'menu',
  'nav',
  'ol',
  'p',
  'pre',
  'section',
  'summary',
  'table',
  'tbody',
  'tfoot',
  'thead',
  'tr',
  'ul',
]);

const TABLE_CELLS: ReadonlySet<string> = new Set(['td', 'th']);

/**
 * Deepest accepted nesting; real pages stay far below it. The HTML parser looks for the
 * match of every close tag among all open elements, so unlimited nesting would let a
 * small page block the event loop for minutes.
 */
const MAX_DEPTH = 256;

/**
 * Receives the events of the HTML parser and keeps what is needed from one document. It
 * holds the state of a single parse, so `HtmlContentExtractor` creates one per document.
 */
export class HtmlContentCollector implements Partial<Handler> {
  private readonly text = new VisibleTextBuffer();
  private readonly jsonLd: string[] = [];
  private readonly images: PageImage[] = [];
  private readonly imageValues = new ImageValueReader();
  private title: string | null = null;
  private siteName: string | null = null;
  private hasMarkup = false;
  private depth = 0;
  /** Depth of the open element whose content is ignored, such as `<template>`. */
  private droppedDepth: number | null = null;
  /** Depth of the outermost open element that is hidden by an attribute or a style. */
  private hiddenDepth: number | null = null;
  /** Raw text of the open `<title>` or JSON-LD script; these are not page text. */
  private rawText: string[] | null = null;

  constructor(private readonly hiddenElements: HiddenElementDetector) {}

  /** @throws PageLoadError when elements are nested too deep. */
  onopentag(name: string, attributes: Record<string, string>): void {
    this.hasMarkup = true;
    this.depth += 1;
    if (this.depth > MAX_DEPTH) {
      throw new PageLoadError(PageFailureReason.TOO_DEEP);
    }
    if (this.droppedDepth !== null) {
      return;
    }
    // A script is never visible, so JSON-LD counts in a hidden element too.
    if (
      this.isJsonLd(name, attributes) ||
      (name === 'title' && this.isVisible())
    ) {
      this.rawText = [];
    }
    if (this.hiddenElements.isDropped(name)) {
      this.droppedDepth = this.depth;
    } else if (this.isVisible()) {
      this.openVisible(name, attributes);
    }
  }

  ontext(text: string): void {
    if (this.rawText !== null) {
      this.rawText.push(text);
    } else if (this.isVisible()) {
      this.text.append(text);
    }
  }

  onclosetag(name: string): void {
    this.finishRawText(name);
    if (this.isVisible()) {
      this.separate(name);
    } else if (this.droppedDepth === this.depth) {
      this.droppedDepth = null;
    } else if (this.hiddenDepth === this.depth) {
      this.hiddenDepth = null;
    }
    this.depth -= 1;
  }

  /** @returns Everything collected; call it after the parser has ended. */
  toContent(): HtmlContent {
    return {
      title: this.title,
      siteName: this.siteName,
      text: this.text.toText(!this.hasMarkup),
      jsonLd: this.jsonLd,
      images: this.images,
      hasMarkup: this.hasMarkup,
    };
  }

  private isVisible(): boolean {
    return this.droppedDepth === null && this.hiddenDepth === null;
  }

  private openVisible(name: string, attributes: Record<string, string>): void {
    if (this.hiddenElements.isHidden(name, attributes)) {
      this.hiddenDepth = this.depth;
      return;
    }
    if (name === 'meta') {
      this.readMeta(attributes);
    } else if (name === 'img') {
      this.readImage(attributes);
    }
    this.separate(name);
  }

  private isJsonLd(name: string, attributes: Record<string, string>): boolean {
    const [mediaType = ''] = (attributes['type'] ?? '').split(';', 1);
    return (
      name === 'script' &&
      mediaType.trim().toLowerCase() === 'application/ld+json'
    );
  }

  private readMeta(attributes: Record<string, string>): void {
    const property = attributes['property'] ?? attributes['name'];
    if (property?.trim().toLowerCase() === 'og:site_name') {
      this.siteName ??= this.toLine([attributes['content'] ?? '']);
    }
  }

  private readImage(attributes: Record<string, string>): void {
    if (this.images.length >= PAGE_IMAGE_LIMITS.maxImages) {
      return;
    }
    const dataSrc = this.imageValues.readSource(attributes['data-src']);
    const src = this.imageValues.readSource(attributes['src']);
    if (dataSrc === null && src === null) {
      return;
    }
    this.images.push({
      dataSrc,
      src,
      alt: this.imageValues.readLabel(attributes['alt']),
      title: this.imageValues.readLabel(attributes['title']),
    });
  }

  private finishRawText(name: string): void {
    if (this.rawText === null) {
      return;
    }
    if (name === 'title') {
      this.title ??= this.toLine(this.rawText);
      this.rawText = null;
    } else if (name === 'script') {
      this.jsonLd.push(this.rawText.join(''));
      this.rawText = null;
    }
  }

  private separate(name: string): void {
    if (BLOCK_ELEMENTS.has(name)) {
      this.text.breakLine();
    } else if (TABLE_CELLS.has(name)) {
      this.text.append(' ');
    }
  }

  private toLine(pieces: readonly string[]): string | null {
    const buffer = new VisibleTextBuffer();
    pieces.forEach((piece) => buffer.append(piece));
    return buffer.toText(false).replaceAll('\n', ' ') || null;
  }
}
