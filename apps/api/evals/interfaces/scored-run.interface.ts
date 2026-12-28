import type { SampleRunResult } from './sample-run-result.interface.js';
import type { SampleScore } from './sample-score.interface.js';

/** A run together with its score, the input of the model report. */
export interface ScoredRun {
  readonly result: SampleRunResult;
  readonly score: SampleScore;
}
