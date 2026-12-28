import type { LlmTokenUsage } from './llm-token-usage.interface.js';

/** A parsed model answer together with the tokens the call consumed. */
export interface LlmJsonResult {
  /** The JSON object the model wrote, not yet validated against any schema. */
  readonly content: unknown;

  /** Token usage of the call, or `null` when the provider sent none or a malformed one. */
  readonly usage: LlmTokenUsage | null;
}
