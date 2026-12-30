import { LlmClient } from '@/llm/llm-client.js';
import { DraftCleaner } from '@/vacancy-extraction/extractor/draft-cleaner.js';
import { DraftGrounder } from '@/vacancy-extraction/extractor/draft-grounder.js';
import { ExtractionAnswerReader } from '@/vacancy-extraction/extractor/extraction-answer.reader.js';
import { NotesComposer } from '@/vacancy-extraction/extractor/notes-composer.js';
import { PageInputBuilder } from '@/vacancy-extraction/extractor/page-input.builder.js';
import { TextLimiter } from '@/vacancy-extraction/extractor/text-limiter.js';
import { TextSanitizer } from '@/vacancy-extraction/extractor/text-sanitizer.js';
import { VacancyPromptBuilder } from '@/vacancy-extraction/extractor/vacancy-prompt.builder.js';
import { VacancyExtractor } from '@/vacancy-extraction/vacancy-extractor.js';
import { HiddenElementDetector } from '@/vacancy-extraction/page/hidden-element.detector.js';
import { HtmlContentExtractor } from '@/vacancy-extraction/page/html-content.extractor.js';
import { JobPostingReader } from '@/vacancy-extraction/page/job-posting.reader.js';
import { PageDecoder } from '@/vacancy-extraction/page/page-decoder.js';
import { VacancyPageParser } from '@/vacancy-extraction/page/vacancy-page-parser.js';
import { TextNormalizer } from '@/vacancy-extraction/text-normalizer.js';

/**
 * Builds the production classes the eval measures: the page parser and the extractor with its
 * real helpers. Only the LLM client is passed in, so the same prompt and rules run as in the API.
 */
export class EvalWiring {
  /** @returns The production page parser, with its collaborators. */
  createParser(): VacancyPageParser {
    const html = new HtmlContentExtractor(new HiddenElementDetector());
    return new VacancyPageParser(
      new PageDecoder(),
      html,
      new JobPostingReader(html),
    );
  }

  /**
   * @param llm - The client that sends the requests (the real one, or a recording wrapper).
   * @returns The production extractor.
   */
  createExtractor(llm: LlmClient): VacancyExtractor {
    const limiter = new TextLimiter();
    const sanitizer = new TextSanitizer();
    return new VacancyExtractor(
      llm,
      new VacancyPromptBuilder(new PageInputBuilder(limiter, sanitizer)),
      new ExtractionAnswerReader(),
      new DraftGrounder(new TextNormalizer()),
      new DraftCleaner(limiter, sanitizer),
      new NotesComposer(limiter),
    );
  }
}
