import { LlmClient } from '@/llm/llm-client.js';
import type { LlmTokenUsage } from '@/llm/interfaces/llm-token-usage.interface.js';
import { ExtractionLanguage } from '@/vacancy-extraction/enums/extraction-language.enum.js';
import { VacancyExtractionError } from '@/vacancy-extraction/exceptions/vacancy-extraction.error.js';
import type { VacancyPage } from '@/vacancy-extraction/interfaces/vacancy-page.interface.js';
import { VacancyPageParser } from '@/vacancy-extraction/page/vacancy-page-parser.js';
import type { EvalSample } from '../interfaces/eval-sample.interface.js';
import type { SampleRunResult } from '../interfaces/sample-run-result.interface.js';
import { EVAL_EXTRACTION_TIMEOUT_MS } from '../eval-gate.constants.js';
import { EvalWiring } from './eval-wiring.js';
import { UnrecordedExtractionProgress } from './unrecorded-extraction-progress.js';
import { RecordingLlmClient } from './recording-llm-client.js';
import { RawAnswerReader } from './raw-answer.reader.js';

/** Usage of a run that made no call. */
const NO_USAGE: LlmTokenUsage = { inputTokens: 0, outputTokens: 0 };

/**
 * Runs the production extraction on one sample, once. Failures are recorded, not hidden: an
 * error, a retry or a skipped call all appear in the result.
 */
export class SampleRunner {
  /**
   * @param parser - The production page parser.
   * @param wiring - Builds the production extractor around each run's client.
   * @param llm - The real client of one model.
   * @param answers - Reads the model's answer as it was written.
   */
  constructor(
    private readonly parser: VacancyPageParser,
    private readonly wiring: EvalWiring,
    private readonly llm: LlmClient,
    private readonly answers: RawAnswerReader,
  ) {}

  /**
   * @param sample - The page to read.
   * @param runIndex - Which of the runs of this sample this is.
   * @returns What the extraction produced, with the raw notes for scoring.
   */
  async run(sample: EvalSample, runIndex: number): Promise<SampleRunResult> {
    const base = {
      sampleId: sample.id,
      runIndex,
      source: sample.source,
      injection: sample.injection,
    };
    let page: VacancyPage;
    try {
      page = this.parser.parse(sample.html, undefined);
    } catch {
      return this.outcome(base, { errorReason: 'page-parse' });
    }
    const pageSources = this.pageSources(page);
    const recorder = new RecordingLlmClient(this.llm);
    const extractor = this.wiring.createExtractor(recorder);
    if (!extractor.hasEnoughContent(page)) {
      return this.outcome(base, { notSent: true, pageSources });
    }
    const started = Date.now();
    try {
      const result = await extractor.extract(
        page,
        ExtractionLanguage.ENGLISH,
        AbortSignal.timeout(EVAL_EXTRACTION_TIMEOUT_MS),
        new UnrecordedExtractionProgress(),
      );
      return this.outcome(base, {
        draft: result.draft,
        attempts: result.attempts,
        usage: result.usage,
        durationMs: Date.now() - started,
        pageSources,
        ...this.rawAnswer(recorder),
      });
    } catch (error: unknown) {
      return this.outcome(base, {
        errorReason: this.reasonOf(error),
        attempts: this.attemptsOf(error, recorder),
        usage: error instanceof VacancyExtractionError ? error.usage : NO_USAGE,
        durationMs: Date.now() - started,
        pageSources,
        ...this.rawAnswer(recorder),
      });
    }
  }

  /** The model's own company, role and notes before any check. */
  private rawAnswer(
    recorder: RecordingLlmClient,
  ): Pick<
    SampleRunResult,
    | 'rawCompany'
    | 'rawRole'
    | 'rawNotes'
    | 'rawConversions'
    | 'rawFilledFields'
    | 'rawOther'
  > {
    const raw = this.answers.read(recorder.lastAnswer());
    return {
      rawCompany: raw.company,
      rawRole: raw.role,
      rawNotes: raw.notes.text,
      rawConversions: raw.notes.conversions,
      rawFilledFields: this.answers.filledFields(recorder.lastAnswer()),
      rawOther: raw.notes.other,
    };
  }

  /** Fills the result fields that a run does not set, so every outcome has the full shape. */
  private outcome(
    base: Pick<
      SampleRunResult,
      'sampleId' | 'runIndex' | 'source' | 'injection'
    >,
    values: Partial<
      Omit<SampleRunResult, 'sampleId' | 'runIndex' | 'source' | 'injection'>
    >,
  ): SampleRunResult {
    return {
      ...base,
      draft: values.draft ?? null,
      notSent: values.notSent ?? false,
      errorReason: values.errorReason ?? null,
      attempts: values.attempts ?? 0,
      durationMs: values.durationMs ?? 0,
      usage: values.usage ?? NO_USAGE,
      pageSources: values.pageSources ?? [],
      rawCompany: values.rawCompany ?? null,
      rawRole: values.rawRole ?? null,
      rawNotes: values.rawNotes ?? null,
      rawConversions: values.rawConversions ?? [],
      rawFilledFields: values.rawFilledFields ?? [],
      rawOther: values.rawOther ?? [],
    };
  }

  /** Title, visible text and the `JobPosting` values: everything a value may come from. */
  private pageSources(page: VacancyPage): string[] {
    const posting = page.jobPosting;
    return [
      page.title ?? '',
      page.text,
      posting?.title ?? '',
      posting?.companyName ?? '',
      posting?.description ?? '',
    ];
  }

  /** The error name or the production reason. Never page text. */
  private reasonOf(error: unknown): string {
    if (error instanceof VacancyExtractionError) {
      return error.llmError === null
        ? error.reason
        : `${error.reason}:${error.llmError.reason}`;
    }
    return error instanceof Error ? error.name : 'unknown';
  }

  private attemptsOf(error: unknown, recorder: RecordingLlmClient): number {
    return error instanceof VacancyExtractionError
      ? error.attempts
      : recorder.answerCount();
  }
}
