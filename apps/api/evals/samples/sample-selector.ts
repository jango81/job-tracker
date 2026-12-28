import type { EvalSample } from '../interfaces/eval-sample.interface.js';

/** Keeps the samples named in `LLM_EVAL_SAMPLES`, for quick checks of a few pages. */
export class SampleSelector {
  /**
   * @param samples - Every sample of the eval set.
   * @param requestedIds - Sample ids to keep; empty keeps all of them.
   * @returns The selected samples, in the order of `samples`.
   * @throws Error naming the unknown ids (ids only, never page content).
   */
  select(
    samples: readonly EvalSample[],
    requestedIds: readonly string[],
  ): EvalSample[] {
    if (requestedIds.length === 0) {
      return [...samples];
    }
    const known = new Set(samples.map((sample) => sample.id));
    const unknown = requestedIds.filter((id) => !known.has(id));
    if (unknown.length > 0) {
      throw new Error(
        `LLM_EVAL_SAMPLES names unknown sample id(s): ${unknown.join(', ')}`,
      );
    }
    return samples.filter((sample) => requestedIds.includes(sample.id));
  }
}
