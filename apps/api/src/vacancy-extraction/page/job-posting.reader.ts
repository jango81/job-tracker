import { Injectable } from '@nestjs/common';
import type { JobPosting } from '../interfaces/job-posting.interface.js';
import { PageFailureReason } from './enums/page-failure-reason.enum.js';
import { PageLoadError } from './exceptions/page-load.error.js';
import { HtmlContentExtractor } from './html-content.extractor.js';
import type { HtmlContent } from './interfaces/html-content.interface.js';
import { ImageValueReader } from './image-value.reader.js';

/** Names of the type in JSON-LD: short, prefixed and as a full URL. */
const JOB_POSTING_TYPE =
  /^(?:schema:|https?:\/\/(?:www\.)?schema\.org\/)?JobPosting$/;

/**
 * Most times a description is read as HTML: some sites escape the markup once or twice
 * before they put it into JSON.
 */
const MAX_HTML_PASSES = 3;

/** Real pages have a few; parsing tens of thousands of broken ones takes long. */
const MAX_SCRIPTS = 100;

/** Logos looked at in a list of them. */
const MAX_LOGOS = 5;

type JsonObject = Readonly<Record<string, unknown>>;

/** Reads the schema.org `JobPosting` that a page declares in JSON-LD. */
@Injectable()
export class JobPostingReader {
  private readonly imageValues = new ImageValueReader();

  constructor(private readonly html: HtmlContentExtractor) {}

  /**
   * Looks at top-level values, arrays and `@graph`. A posting nested in another entity,
   * for example in a list of similar jobs, is not the subject of the page and is ignored.
   *
   * @param scripts - Contents of the JSON-LD scripts; malformed ones are ignored.
   * @returns The posting, or `null` when there is not exactly one, it is empty (a logo
   * alone does not count) or the page has too many scripts to tell.
   */
  read(scripts: readonly string[]): JobPosting | null {
    if (scripts.length > MAX_SCRIPTS) {
      return null;
    }
    const postings = this.findPostings(scripts);
    const [posting] = postings;
    if (posting === undefined || postings.length > 1) {
      return null;
    }
    const organization = this.readOrganization(posting['hiringOrganization']);
    const title = this.toLine(posting['title']);
    const companyName = this.toLine(
      this.isObject(organization) ? organization['name'] : organization,
    );
    const description = this.toText(posting['description']);
    // A logo alone is no vacancy: it must not lead to a paid model call.
    if ([title, companyName, description].every((value) => value === null)) {
      return null;
    }
    const logoUrl = this.isObject(organization)
      ? this.readLogo(organization['logo'])
      : null;
    return { title, companyName, description, logoUrl };
  }

  /** Iterative, because the nesting depth is chosen by the page. Stops at the second one. */
  private findPostings(scripts: readonly string[]): JsonObject[] {
    const postings: JsonObject[] = [];
    for (const script of scripts) {
      const pending: unknown[] = [this.parse(script)];
      while (pending.length > 0 && postings.length < 2) {
        const value = pending.pop();
        if (Array.isArray(value)) {
          for (const item of value) {
            pending.push(item);
          }
        } else if (this.isObject(value)) {
          if (this.isJobPosting(value['@type'])) {
            postings.push(value);
          }
          pending.push(value['@graph']);
        }
      }
    }
    return postings;
  }

  private parse(script: string): unknown {
    try {
      return JSON.parse(script);
    } catch {
      return this.parseWithoutControls(script);
    }
  }

  /** Many sites put raw line breaks into the description, which JSON does not allow. */
  private parseWithoutControls(script: string): unknown {
    try {
      return JSON.parse(script.replaceAll(/\p{Cc}/gu, ' '));
    } catch {
      return undefined;
    }
  }

  private isObject(value: unknown): value is JsonObject {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  private isJobPosting(type: unknown): boolean {
    const types: unknown[] = Array.isArray(type) ? type : [type];
    return types.some(
      (name) => typeof name === 'string' && JOB_POSTING_TYPE.test(name),
    );
  }

  /** The organisation that hires; of several, the first one. */
  private readOrganization(value: unknown): unknown {
    const [first]: unknown[] = Array.isArray(value) ? value : [value];
    return first;
  }

  /** A URL, an `ImageObject` or a list of those; lists are not nested. */
  private readLogo(logo: unknown): string | null {
    const items: unknown[] = Array.isArray(logo)
      ? logo.slice(0, MAX_LOGOS)
      : [logo];
    for (const item of items) {
      const url = this.isObject(item)
        ? (this.imageValues.readSource(item['url']) ??
          this.imageValues.readSource(item['contentUrl']))
        : this.imageValues.readSource(item);
      if (url !== null) {
        return url;
      }
    }
    return null;
  }

  private toLine(value: unknown): string | null {
    return this.toText(value)?.replaceAll('\n', ' ') ?? null;
  }

  /**
   * Text without any real element may still be escaped markup, so it is read again.
   * Escaped markup next to real elements is text that visitors see and stays as is.
   */
  private toText(value: unknown): string | null {
    if (typeof value !== 'string') {
      return null;
    }
    let text = value;
    for (let pass = 0; pass < MAX_HTML_PASSES; pass += 1) {
      const content = this.extract(text);
      if (content === null) {
        return null;
      }
      const isStable = content.hasMarkup || content.text === text;
      text = content.text;
      if (isStable) {
        break;
      }
    }
    return text || null;
  }

  /** A field nested too deep is left out: the text of the page may still be readable. */
  private extract(html: string): HtmlContent | null {
    try {
      return this.html.extract(html);
    } catch (error) {
      if (
        error instanceof PageLoadError &&
        error.reason === PageFailureReason.TOO_DEEP
      ) {
        return null;
      }
      throw error;
    }
  }
}
