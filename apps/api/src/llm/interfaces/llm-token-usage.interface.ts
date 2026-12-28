/** Tokens one provider call consumed, as the provider reports them. */
export interface LlmTokenUsage {
  /** Tokens of the prompt (`prompt_tokens`). */
  readonly inputTokens: number;

  /** Tokens of the answer (`completion_tokens`). */
  readonly outputTokens: number;
}
