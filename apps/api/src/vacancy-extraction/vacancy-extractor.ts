import { Injectable } from '@nestjs/common';
import { APPLICATION_LIMITS } from '@/applications/applications.constants.js';
import { LlmClientErrorReason } from '@/llm/enums/llm-client-error-reason.enum.js';
import { LlmClient } from '@/llm/llm-client.js';
import { LlmClientError } from '@/llm/llm-client.error.js';
import type { LlmMessage } from '@/llm/interfaces/llm-message.interface.js';
import type { LlmTokenUsage } from '@/llm/interfaces/llm-token-usage.interface.js';
import { ExtractionLanguage } from './enums/extraction-language.enum.js';
import { VacancyExtractionFailureReason } from './enums/vacancy-extraction-failure-reason.enum.js';
import { VacancyExtractionError } from './exceptions/vacancy-extraction.error.js';
import { ExtractionAnswerReader } from './extractor/extraction-answer.reader.js';
import { DraftCleaner } from './extractor/draft-cleaner.js';
import { DraftGrounder } from './extractor/draft-grounder.js';
import { NotesComposer } from './extractor/notes-composer.js';
import { TokenUsageTally } from './extractor/token-usage-tally.js';
import { VacancyPromptBuilder } from './extractor/vacancy-prompt.builder.js';
import type { ComposedNotes } from './interfaces/composed-notes.interface.js';
import type { ModelAnswer } from './interfaces/model-answer.interface.js';
import type { PageEvidence } from './interfaces/page-evidence.interface.js';
import type { VacancyFacts } from './interfaces/vacancy-facts.interface.js';
import type { VacancyDraft } from './interfaces/vacancy-draft.interface.js';
import type { VacancyExtractionProgress } from './interfaces/vacancy-extraction-progress.interface.js';
import type { VacancyExtractionResult } from './interfaces/vacancy-extraction-result.interface.js';
import type { VacancyPage } from './interfaces/vacancy-page.interface.js';
import { VACANCY_EXTRACTION_LIMITS } from './vacancy-extraction.constants.js';

/** A usable answer, or a failed attempt and whether another attempt may follow it. */
type AttemptOutcome =
  | { readonly answer: ModelAnswer }
  | {
      readonly reason: VacancyExtractionFailureReason;
      readonly llmError: LlmClientError | null;
      readonly retryable: boolean;
    };

/**
 * Reads one vacancy from a page with the model: builds the prompt, asks for one answer,
 * checks it, retries once on a bad answer and turns the answer into a draft. It holds no
 * state between calls and writes no logs; the caller logs the result or the error, and follows
 * the attempts and tokens through the progress object.
 */
@Injectable()
export class VacancyExtractor {
  /**
   * @param llm - Sends the chat request. Abstract, so tests use a fake.
   * @param prompts - Builds the system and user messages.
   * @param answers - Checks the shape of the model answer.
   * @param grounder - Decides whether a value is really on the page.
   * @param cleaner - Turns the values into storable text.
   * @param composer - Builds the notes text from the cleaned facts.
   */
  constructor(
    private readonly llm: LlmClient,
    private readonly prompts: VacancyPromptBuilder,
    private readonly answers: ExtractionAnswerReader,
    private readonly grounder: DraftGrounder,
    private readonly cleaner: DraftCleaner,
    private readonly composer: NotesComposer,
  ) {}

  /**
   * Tells whether the page has enough content to send to the model: a `JobPosting`, or at
   * least 200 characters of visible text. The caller checks it before it charges an attempt.
   *
   * @param page - The loaded page.
   * @returns `false` when the model should not be called.
   */
  hasEnoughContent(page: VacancyPage): boolean {
    return (
      page.jobPosting !== null ||
      page.text.trim().length >= VACANCY_EXTRACTION_LIMITS.minPageTextLength
    );
  }

  /**
   * Extracts the draft of one page. A page with no single vacancy is a result with a `null`
   * draft, not an error. A cancellation and an error that is not from the model pass through
   * unchanged.
   *
   * @param page - The untrusted page content.
   * @param language - Language of `notes`.
   * @param signal - Cancels the model calls.
   * @param progress - Told before each model call and for every usage the provider reports,
   * so the caller keeps the record even when the call never returns.
   * @returns The draft or `null`, the summed token usage and the attempt count.
   * @throws The abort reason of `signal`, unchanged, when it is aborted.
   * @throws VacancyExtractionError when the model failed or gave no usable answer.
   */
  async extract(
    page: VacancyPage,
    language: ExtractionLanguage,
    signal: AbortSignal,
    progress: VacancyExtractionProgress,
  ): Promise<VacancyExtractionResult> {
    const messages = this.prompts.build(page, language);
    const tally = new TokenUsageTally();
    for (let attempt = 1; ; attempt += 1) {
      const outcome = await this.runAttempt(messages, signal, tally, progress);
      if ('answer' in outcome) {
        return {
          draft: this.toDraft(outcome.answer, page, language),
          usage: tally.total(),
          attempts: attempt,
        };
      }
      if (
        !outcome.retryable ||
        attempt >= VACANCY_EXTRACTION_LIMITS.maxAttempts
      ) {
        throw new VacancyExtractionError({
          reason: outcome.reason,
          llmError: outcome.llmError,
          usage: tally.total(),
          attempts: attempt,
        });
      }
    }
  }

  /**
   * Makes one model call and checks its answer. Reports the attempt before the call, and every
   * usage the provider reports (failed calls included) to the tally and to the progress object.
   *
   * @throws The abort reason of `signal` when it was aborted.
   * @throws Any error that is not an `LlmClientError`, unchanged.
   */
  private async runAttempt(
    messages: readonly LlmMessage[],
    signal: AbortSignal,
    tally: TokenUsageTally,
    progress: VacancyExtractionProgress,
  ): Promise<AttemptOutcome> {
    progress.attemptStarted();
    try {
      const result = await this.llm.completeJson(
        { messages, maxTokens: VACANCY_EXTRACTION_LIMITS.maxOutputTokens },
        signal,
      );
      this.recordUsage(result.usage, tally, progress);
      const answer = this.answers.read(result.content);
      return answer === null
        ? {
            reason: VacancyExtractionFailureReason.INVALID_ANSWER,
            llmError: null,
            retryable: true,
          }
        : { answer };
    } catch (error: unknown) {
      if (signal.aborted) {
        throw signal.reason;
      }
      if (!(error instanceof LlmClientError)) {
        throw error;
      }
      this.recordUsage(error.usage, tally, progress);
      return {
        reason: VacancyExtractionFailureReason.MODEL_ERROR,
        llmError: error,
        retryable: error.reason === LlmClientErrorReason.INVALID_RESPONSE,
      };
    }
  }

  /** Adds a known usage to the tally and reports it; an unknown usage is ignored. */
  private recordUsage(
    usage: LlmTokenUsage | null,
    tally: TokenUsageTally,
    progress: VacancyExtractionProgress,
  ): void {
    if (usage === null) {
      return;
    }
    tally.add(usage);
    progress.usageReported(usage);
  }

  /**
   * Applies the company rule and the cleaning to an answer, then builds the notes from the
   * facts. A closed or non-vacancy page gives `null`, and so does a page where neither company
   * nor role is found.
   */
  private toDraft(
    answer: ModelAnswer,
    page: VacancyPage,
    language: ExtractionLanguage,
  ): VacancyDraft | null {
    if (!answer.isVacancy) {
      return null;
    }
    const evidence: PageEvidence = this.grounder.prepare(page);
    const company = this.grounder.choose(
      this.cleaner.cleanLine(
        answer.company,
        APPLICATION_LIMITS.companyMaxLength,
      ),
      this.cleaner.cleanLine(
        page.jobPosting?.companyName ?? null,
        APPLICATION_LIMITS.companyMaxLength,
      ),
      evidence,
    );
    const role = this.grounder.choose(
      this.cleaner.cleanLine(answer.role, APPLICATION_LIMITS.roleMaxLength),
      this.cleaner.cleanLine(
        page.jobPosting?.title ?? null,
        APPLICATION_LIMITS.roleMaxLength,
      ),
      evidence,
    );
    if (company === null && role === null) {
      return null;
    }
    const notes = this.composeNotes(answer.notes, language);
    return {
      company,
      role,
      notes: notes.notes,
      notesShortened: notes.shortened,
    };
  }

  /**
   * Cleans the facts and composes the notes. Without facts there are no notes, and the flag
   * is only true when notes exist.
   */
  private composeNotes(
    facts: VacancyFacts | null,
    language: ExtractionLanguage,
  ): ComposedNotes {
    if (facts === null) {
      return { notes: null, shortened: false };
    }
    const cleaned = this.cleaner.cleanFacts(facts);
    const composed = this.composer.compose(cleaned.facts, language);
    return {
      notes: composed.notes,
      shortened:
        composed.notes !== null && (composed.shortened || cleaned.shortened),
    };
  }
}
