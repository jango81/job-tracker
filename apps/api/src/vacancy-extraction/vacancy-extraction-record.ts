import { ExtractionLogResult } from './enums/extraction-log-result.enum.js';
import type { ExtractionQuotaReceipt } from './interfaces/extraction-quota-receipt.interface.js';
import type { LlmTokenUsage } from '../llm/interfaces/llm-token-usage.interface.js';
import type { VacancyExtractionModelFailure } from './interfaces/vacancy-extraction-model-failure.interface.js';
import type { VacancyExtractionRecordSummary } from './interfaces/vacancy-extraction-record-summary.interface.js';

/** A network code is a short machine token such as `ECONNREFUSED`; anything else is dropped. */
const NETWORK_CODE_PATTERN = /^[A-Za-z0-9_.-]{1,64}$/;

/**
 * What happened in one extraction request, collected while it runs and written to the log
 * once it ends. It keeps the host only, never the full link, and no page text.
 */
export class VacancyExtractionRecord {
  /** Host of the link, or `null` when it cannot be read. */
  readonly host: string | null;

  private result: ExtractionLogResult = ExtractionLogResult.UNAVAILABLE;
  private jobPostingFound = false;
  private usage: LlmTokenUsage = { inputTokens: 0, outputTokens: 0 };
  private attempts = 0;
  private quotaReceipt: ExtractionQuotaReceipt | null = null;
  private modelFailure: VacancyExtractionModelFailure | null = null;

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

  /** Records the tokens and the model calls spent so far. */
  setModelSpend(usage: LlmTokenUsage, attempts: number): void {
    this.usage = usage;
    this.attempts = attempts;
  }

  /** Records the machine-readable cause of a model failure. */
  setModelFailure(failure: VacancyExtractionModelFailure): void {
    const networkCode =
      failure.networkCode !== null &&
      NETWORK_CODE_PATTERN.test(failure.networkCode)
        ? failure.networkCode
        : null;
    this.modelFailure = { ...failure, networkCode };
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
      modelFailureReason: this.modelFailure?.reason ?? null,
      providerStatus: this.modelFailure?.status ?? null,
      networkCode: this.modelFailure?.networkCode ?? null,
    };
  }
}
