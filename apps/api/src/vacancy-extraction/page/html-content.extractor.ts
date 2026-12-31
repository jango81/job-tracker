import { Injectable } from '@nestjs/common';
import { Parser } from 'htmlparser2';
import { HiddenElementDetector } from './hidden-element.detector.js';
import { HtmlContentCollector } from './html-content.collector.js';
import type { HtmlContent } from './interfaces/html-content.interface.js';

/**
 * Extracts content from HTML. It reads a stream of parser events and never builds a
 * document tree, so the size of the input cannot exhaust the stack.
 */
@Injectable()
export class HtmlContentExtractor {
  constructor(private readonly hiddenElements: HiddenElementDetector) {}

  /**
   * @param html - Untrusted HTML; broken markup is accepted.
   * @returns Title, site name, visible text, JSON-LD scripts and images.
   * @throws PageLoadError when elements are nested too deep.
   */
  extract(html: string): HtmlContent {
    const collector = new HtmlContentCollector(this.hiddenElements);
    const parser = new Parser(collector);
    parser.write(html);
    parser.end();
    return collector.toContent();
  }
}
