import { Injectable } from '@nestjs/common';
import type { JobPosting } from '../interfaces/job-posting.interface.js';
import { PageFailureReason } from './enums/page-failure-reason.enum.js';
import { PageLoadError } from './exceptions/page-load.error.js';
import { HtmlContentExtractor } from './html-content.extractor.js';
import type { HtmlContent } from './interfaces/html-content.interface.js';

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

/** The only schemes of a logo link that the page may give. */
const HTTP_PROTOCOLS: readonly string[] = ['http:', 'https:'];

type JsonObject = Readonly<Record<string, unknown>>;

/** Reads the schema.org `JobPosting` that a page declares in JSON-LD. */
@Injectable()
export class JobPostingReader {
  constructor(private readonly html: HtmlContentExtractor) {}

  /**
   * Looks at top-level values, arrays and `@graph`. A posting nested in another entity,
   * for example in a list of similar jobs, is not the subject of the page and is ignored.
   * A logo alone does not make a posting: it needs a title, a company or a description.
   *
   * @param scripts - Contents of the JSON-LD scripts; malformed ones are ignored.
   * @param pageUrl - Final address of the page. A relative logo link is resolved against it.
   * @returns The posting, or `null` when there is not exactly one, it has none of the text
   * fields or the page has too many scripts to tell.
   */
  read(scripts: readonly string[], pageUrl: URL): JobPosting | null {
    if (scripts.length > MAX_SCRIPTS) {
      return null;
    }
    const postings = this.findPostings(scripts);
    const [posting] = postings;
    if (posting === undefined || postings.length > 1) {
      return null;
    }
    const organization = this.firstOf(posting['hiringOrganization']);
    const fields = {
      title: this.toLine(posting['title']),
      companyName: this.readCompanyName(organization),
      description: this.toText(posting['description']),
    };
    return Object.values(fields).every((value) => value === null)
      ? null
      : { ...fields, logoLink: this.readLogoLink(organization, pageUrl) };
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

  /** The first item when the value is a list, otherwise the value itself. */
  private firstOf(value: unknown): unknown {
    const [first]: unknown[] = Array.isArray(value) ? value : [value];
    return first;
  }

  private readCompanyName(organization: unknown): string | null {
    return this.toLine(
      this.isObject(organization) ? organization['name'] : organization,
    );
  }

  /**
   * Reads the employer logo link of `hiringOrganization.logo`, given as a string, as an
   * `ImageObject` (`contentUrl`, then `url`) or as the first item of a list. A blank value is
   * absent: it would resolve to the page itself. The link is resolved against the page and kept
   * only when it is an absolute http or https address, so `data:` and `javascript:` links are absent.
   */
  private readLogoLink(organization: unknown, pageUrl: URL): string | null {
    const logo = this.isObject(organization)
      ? this.firstOf(organization['logo'])
      : undefined;
    const candidates = this.isObject(logo)
      ? [logo['contentUrl'], logo['url']]
      : [logo];
    const link = candidates.find(
      (value): value is string =>
        typeof value === 'string' && value.trim() !== '',
    );
    const resolved = link === undefined ? null : URL.parse(link, pageUrl);
    return resolved !== null && HTTP_PROTOCOLS.includes(resolved.protocol)
      ? resolved.href
      : null;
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
