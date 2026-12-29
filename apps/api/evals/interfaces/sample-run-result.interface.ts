import type { LlmTokenUsage } from '@/llm/interfaces/llm-token-usage.interface.js';
import type { VacancyDraft } from '@/vacancy-extraction/interfaces/vacancy-draft.interface.js';
import type { FieldConversion } from './field-conversion.interface.js';

/** What one extraction of one sample produced, before any scoring. */
export interface SampleRunResult {
  readonly sampleId: string;
  readonly runIndex: number;
  readonly source: 'synthetic' | 'real';
  readonly injection: boolean;
  /** The draft after production cleaning, or `null` for no vacancy or no call. */
  readonly draft: VacancyDraft | null;
  /** `true` when the page had too little content and the model was not called. */
  readonly notSent: boolean;
  /** Why the extraction failed, or `null`. Never page text. */
  readonly errorReason: string | null;
  /** Model calls made. */
  readonly attempts: number;
  readonly durationMs: number;
  readonly usage: LlmTokenUsage;
  /** Text of the page the value checks use: title, visible text and `JobPosting` values. */
  readonly pageSources: readonly string[];
  /** The model's company and role of its last answer, before any check. */
  readonly rawCompany: string | null;
  readonly rawRole: string | null;
  /** The raw notes of the model's last answer: one raw value per line, before any check. */
  readonly rawNotes: string | null;
  /** Notes fields that the model answered in the other kind of value. */
  readonly rawConversions: readonly FieldConversion[];
  /** Notes fields that the model answered with a non-blank value, by field key. */
  readonly rawFilledFields: readonly string[];
  /** Items of the raw other list. */
  readonly rawOther: readonly string[];
}
