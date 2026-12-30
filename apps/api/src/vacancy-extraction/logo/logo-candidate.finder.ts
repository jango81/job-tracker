import { Injectable } from '@nestjs/common';
import type { CompanyName } from '../interfaces/company-name.interface.js';
import type { PageImage } from '../interfaces/page-image.interface.js';
import type { VacancyPage } from '../interfaces/vacancy-page.interface.js';
import { PAGE_IMAGE_LIMITS } from '../page/page.constants.js';
import { TextNormalizer } from '../text-normalizer.js';
import { CompanyNameMatcher } from './company-name.matcher.js';

/** Downloads are expensive, so only the best candidates are tried. */
const MAX_CANDIDATES = 3;

const WEB_PROTOCOLS: ReadonlySet<string> = new Set(['http:', 'https:']);

/**
 * Base to read the path of a source as written: resolved against the page, a relative
 * source would take the company name from the address of the page.
 */
const NEUTRAL_BASE = 'http://source.invalid/';

const FILE_EXTENSION = /\.[^.]*$/;

/**
 * Longest part of a normalised label or path that is searched: normalisation can make a
 * text many times longer.
 */
const MAX_SEARCH_LENGTH = 2048;

/** A usable image with its texts, each normalised once. */
interface SearchedImage {
  readonly url: string;
  /** Normalised `alt` and `title`. */
  readonly labels: readonly string[];
  /** Decoded paths of the usable sources, as written. */
  readonly paths: readonly string[];
  readonly normalizedPaths: readonly string[];
}

/**
 * Picks the addresses that may hold the logo of the company, from what the page declares
 * and what its images say. It reads nothing from the network.
 *
 * It does **not** protect against SSRF: a result may point anywhere. It must be loaded with
 * `GuardedHttpClient`, which checks every request and redirect.
 */
@Injectable()
export class LogoCandidateFinder {
  constructor(
    private readonly matcher: CompanyNameMatcher,
    private readonly normalizer: TextNormalizer,
  ) {}

  /**
   * The declared `JobPosting` logo comes first, then images that name the company: those
   * with the word "logo", then those named exactly like the company, both in page order.
   *
   * @param page - The untrusted page.
   * @param companyName - Company of the draft, or `null`; images need it.
   * @returns At most 3 different absolute `http` or `https` URLs without credentials or
   * fragment, best first. Never throws for any page.
   */
  find(page: VacancyPage, companyName: string | null): readonly string[] {
    const name = this.matcher.parse(companyName);
    const declared = this.declaredLogo(page, name);
    const images = name === null ? [] : this.matchingImages(page, name);
    const urls = declared === null ? images : [declared, ...images];
    return [...new Set(urls)].slice(0, MAX_CANDIDATES);
  }

  /** A posting of another company is probably from an agency, so its logo is skipped. */
  private declaredLogo(
    page: VacancyPage,
    name: CompanyName | null,
  ): string | null {
    const posting = page.jobPosting;
    if (posting === null || posting.logoUrl === null) {
      return null;
    }
    const postingName = this.matcher.parse(posting.companyName);
    if (
      name !== null &&
      postingName !== null &&
      !this.matcher.isSameCompany(name, postingName)
    ) {
      return null;
    }
    return this.resolve(posting.logoUrl, page.url);
  }

  /** Images with "logo" and the name, then images named exactly like the company. */
  private matchingImages(page: VacancyPage, name: CompanyName): string[] {
    const withLogo: string[] = [];
    const exactlyNamed: string[] = [];
    for (const image of page.images) {
      const searched = this.searchedImage(image, page.url);
      if (searched === null || !this.isNamed(searched, name)) {
        continue;
      }
      const { url, labels, normalizedPaths } = searched;
      if ([...labels, ...normalizedPaths].some((text) => this.hasLogo(text))) {
        withLogo.push(url);
      } else if (this.isNamedExactly(searched, name)) {
        exactlyNamed.push(url);
      }
    }
    return [...withLogo, ...exactlyNamed];
  }

  /** @returns `null` when the image has no usable source. */
  private searchedImage(
    image: PageImage,
    pageUrl: string,
  ): SearchedImage | null {
    const sources = [image.dataSrc, image.src]
      .filter((source) => source !== null)
      .map((source) => ({ source, url: this.resolve(source, pageUrl) }))
      .filter(({ url }) => url !== null);
    const url = sources[0]?.url;
    if (!url) {
      return null;
    }
    const paths = sources.map(({ source }) => this.readPath(source));
    return {
      url,
      labels: [image.alt, image.title]
        .filter((label) => label !== null)
        .map((label) => this.toSearchText(label)),
      paths,
      normalizedPaths: paths.map((path) => this.toSearchText(path)),
    };
  }

  private isNamed(image: SearchedImage, name: CompanyName): boolean {
    const paths = this.matcher.canMatchUrl(name) ? image.normalizedPaths : [];
    return [...image.labels, ...paths].some((text) =>
      this.matcher.isNamedIn(name, text),
    );
  }

  /** File names are read only when no label is the name. */
  private isNamedExactly(image: SearchedImage, name: CompanyName): boolean {
    const isName = (text: string): boolean => {
      const other = this.matcher.parseNormalized(text);
      return other !== null && this.matcher.isSameCompany(name, other);
    };
    return (
      image.labels.some(isName) ||
      (this.matcher.canMatchUrl(name) &&
        image.paths.some((path) =>
          isName(this.toSearchText(this.readFileName(path))),
        ))
    );
  }

  /**
   * @returns The absolute URL, or `null` when it cannot be loaded as a public image or is
   * the page itself, as a source such as `#icon` is.
   */
  private resolve(value: string, pageUrl: string): string | null {
    const url = URL.parse(value, pageUrl);
    if (
      url === null ||
      !WEB_PROTOCOLS.has(url.protocol) ||
      url.username !== '' ||
      url.password !== ''
    ) {
      return null;
    }
    url.hash = '';
    const page = URL.parse(pageUrl);
    if (page !== null) {
      page.hash = '';
    }
    return url.href !== page?.href &&
      url.href.length <= PAGE_IMAGE_LIMITS.maxUrlLength
      ? url.href
      : null;
  }

  /** Decoded path of a source, without host, query and fragment. */
  private readPath(source: string): string {
    const path = URL.parse(source, NEUTRAL_BASE)?.pathname ?? '';
    try {
      return decodeURIComponent(path);
    } catch {
      return path;
    }
  }

  private readFileName(path: string): string {
    return path.slice(path.lastIndexOf('/') + 1).replace(FILE_EXTENSION, '');
  }

  private hasLogo(text: string): boolean {
    return ` ${text} `.includes(' logo ');
  }

  private toSearchText(value: string): string {
    return this.normalizer.normalize(value).slice(0, MAX_SEARCH_LENGTH);
  }
}
