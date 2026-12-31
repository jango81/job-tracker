import { ExtractionLogResult } from './enums/extraction-log-result.enum.js';
import type { LogoLogResult } from './enums/logo-log-result.enum.js';
import type { ExtractionQuotaReceipt } from './quota/interfaces/extraction-quota-receipt.interface.js';
import type { LlmTokenUsage } from '@/llm/interfaces/llm-token-usage.interface.js';
import type { VacancyExtractionProgress } from './interfaces/vacancy-extraction-progress.interface.js';
import type { VacancyExtractionError } from './exceptions/vacancy-extraction.error.js';

/** A network code is a short machine token such as `ECONNREFUSED`; anything else is dropped. */
const NETWORK_CODE_PATTERN = /^[A-Za-z0-9_.-]{1,64}$/;

/** The fields of one extraction that the log line holds. None of them is page text or a URL. */
interface VacancyExtractionRecordSummary {
  /** Host of the link, or `null` when it cannot be read. */
  readonly host: string | null;
  /** Model name, or `null` when the model is not configured. */
  readonly model: string | null;
  readonly result: ExtractionLogResult;
  /** Whether the page declared a `JobPosting`. */
  readonly jobPostingFound: boolean;
  readonly inputTokens: number;
  readonly outputTokens: number;
  /** Model calls made. */
  readonly attempts: number;
  /** Cause of a model failure (`LlmClientErrorReason` or `VacancyExtractionFailureReason`), or `null`. */
  readonly modelFailureReason: string | null;
  /** HTTP status of the provider on a model failure, or `null`. */
  readonly providerStatus: number | null;
  /** Network code of a model failure, or `null`. */
  readonly networkCode: string | null;
  /** `true` when the attempt was returned, `false` when a refund was due but not made, `null` when none was due. */
  readonly refunded: boolean | null;
  /** `true` when the draft's notes were shortened. Never the notes text. */
  readonly notesShortened: boolean;
  /** What happened to the logo, or `null` when the logo step was not reached. Never its key. */
  readonly logoResult: LogoLogResult | null;
}

/**
 * What happened in one extraction request, collected while it runs and written to the log
 * once it ends. It keeps the host only, never the full link, and no page text.
 */
export class VacancyExtractionRecord implements VacancyExtractionProgress {
  /** Host of the link, or `null` when it cannot be read. */
  private readonly host: string | null;

  private result: ExtractionLogResult = ExtractionLogResult.UNAVAILABLE;
  private jobPostingFound = false;
  private usage: LlmTokenUsage = { inputTokens: 0, outputTokens: 0 };
  private attempts = 0;
  private quotaReceipt: ExtractionQuotaReceipt | null = null;
  private modelFailureReason: string | null = null;
  private modelStatus: number | null = null;
  private modelNetworkCode: string | null = null;
  private refunded: boolean | null = null;
  private notesShortened = false;
  private logoResult: LogoLogResult | null = null;

  /**
   * @param url - The link the user gave; only its host is kept.
   * @param model - Model name, or `null` when the model is not configured.
   */
  constructor(
    url: string,
    private readonly model: string | null,
  ) {
    this.host = URL.parse(url)?.host || null;
  }

  /** The receipt of the charged attempt, or `null` when nothing was charged. */
  get receipt(): ExtractionQuotaReceipt | null {
    return this.quotaReceipt;
  }

  /** Stores the outcome. Until it is set, the outcome is `unavailable`. */
  setResult(result: ExtractionLogResult): void {
    this.result = result;
  }

  /** Records whether the page declared a `JobPosting`. */
  setJobPostingFound(found: boolean): void {
    this.jobPostingFound = found;
  }

  /** Records whether the draft's notes were shortened. The text itself is never recorded. */
  setNotesShortened(shortened: boolean): void {
    this.notesShortened = shortened;
  }

  /** Records what happened to the logo. Its key and address are never recorded. */
  setLogoResult(result: LogoLogResult): void {
    this.logoResult = result;
  }

  /** Counts a model call when it starts, so a call that never returns is still counted. */
  attemptStarted(): void {
    this.attempts += 1;
  }

  /** Adds the tokens the provider reported, including those of an answer that was refused. */
  usageReported(usage: LlmTokenUsage): void {
    this.usage = {
      inputTokens: this.usage.inputTokens + usage.inputTokens,
      outputTokens: this.usage.outputTokens + usage.outputTokens,
    };
  }

  /**
   * Records the result of a refund. Once an attempt was returned, a later report of a refusal
   * does not overwrite it.
   */
  setRefunded(returned: boolean): void {
    if (returned || this.refunded === null) {
      this.refunded = returned;
    }
  }

  /** Records the machine-readable cause of a model failure. */
  setModelFailure(error: VacancyExtractionError): void {
    const code = error.llmError?.code ?? null;
    this.modelFailureReason = error.llmError?.reason ?? error.reason;
    this.modelStatus = error.llmError?.status ?? null;
    this.modelNetworkCode =
      code !== null && NETWORK_CODE_PATTERN.test(code) ? code : null;
  }

  /** Keeps the receipt of the charged attempt, so a failure can return it. */
  attachReceipt(receipt: ExtractionQuotaReceipt): void {
    this.quotaReceipt = receipt;
  }

  /** The fields for the log line. */
  summary(): VacancyExtractionRecordSummary {
    return {
      host: this.host,
      model: this.model,
      result: this.result,
      jobPostingFound: this.jobPostingFound,
      inputTokens: this.usage.inputTokens,
      outputTokens: this.usage.outputTokens,
      attempts: this.attempts,
      modelFailureReason: this.modelFailureReason,
      providerStatus: this.modelStatus,
      networkCode: this.modelNetworkCode,
      refunded: this.refunded,
      notesShortened: this.notesShortened,
      logoResult: this.logoResult,
    };
  }
}
