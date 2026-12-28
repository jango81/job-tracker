/** Limits a model must meet to pass the eval. */
export const EVAL_GATE = {
  /** Smallest share of correct answers for company and role together, and for the vacancy decision. */
  minShare: 0.9,
  /** Largest share of must-keep facts that may be missing from the notes. */
  maxMissingMustKeepShare: 0.1,
} as const;

/** Time limit of one extraction in the eval, the same as the production request. */
export const EVAL_EXTRACTION_TIMEOUT_MS = 35_000;

/** Calls per sample, so that the spread of answers is visible. */
export const EVAL_RUNS_PER_SAMPLE = 2;

/** Samples sent to the provider at the same time. */
export const EVAL_CONCURRENCY = 3;

/** Longest notes the production cleaner returns; the eval checks it again. */
export const EVAL_NOTES_MAX_LENGTH = 1_500;

/** Raw notes longer than this are reported, because the prompt asks for at most 800 characters. */
export const EVAL_PROMPT_NOTES_LENGTH = 800;
