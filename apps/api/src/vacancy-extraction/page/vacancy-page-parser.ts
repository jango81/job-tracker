import { Injectable } from '@nestjs/common';
import type { VacancyPage } from '../interfaces/vacancy-page.interface.js';
import { HtmlContentExtractor } from './html-content.extractor.js';
import { JobPostingReader } from './job-posting.reader.js';
import { PageDecoder } from './page-decoder.js';

/** Turns a downloaded HTML page into the text and vacancy data it holds. */
@Injectable()
export class VacancyPageParser {
  constructor(
    private readonly decoder: PageDecoder,
    private readonly html: HtmlContentExtractor,
    private readonly jobPostings: JobPostingReader,
  ) {}

  /**
   * @param body - Raw page. It is parsed synchronously, so the caller limits its size.
   * @param contentType - Raw `Content-Type` header, for the encoding.
   * @param pageUrl - Final address of the page, after redirects; relative links are
   * resolved against it.
   * @returns The content of the page; scripts, comments and hidden elements are left out.
   * @throws PageLoadError with `PageFailureReason.TOO_DEEP` when elements are nested too
   * deep to be parsed safely.
   */
  parse(
    body: Buffer,
    contentType: string | undefined,
    pageUrl: URL,
  ): VacancyPage {
    const { title, siteName, text, jsonLd } = this.html.extract(
      this.decoder.decode(body, contentType),
    );
    return {
      title,
      siteName,
      text,
      jobPosting: this.jobPostings.read(jsonLd, pageUrl),
    };
  }
}
