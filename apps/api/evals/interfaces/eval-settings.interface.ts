/** Settings of one eval run, read from the environment. */
export interface EvalSettings {
  /** Bearer key of the provider. Never printed. */
  readonly apiKey: string;

  /** Base URL shared by every compared model, without trailing slashes. */
  readonly baseUrl: string;

  /** Models to compare, in order, without duplicates. */
  readonly models: readonly string[];

  /** Extra provider parameters, the same object `LLM_EXTRA_BODY` holds in production. */
  readonly extraBody: Readonly<Record<string, unknown>>;

  /** Sample ids to run (`LLM_EVAL_SAMPLES`); empty means every sample. */
  readonly sampleIds: readonly string[];
}
