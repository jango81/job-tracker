/** Why a vacancy extraction failed after its last attempt. For logs and internal decisions only. */
export enum VacancyExtractionFailureReason {
  /** The model answered, but the answer did not have the expected shape. */
  INVALID_ANSWER = 'invalid-answer',

  /** The model call failed; the cause is on `VacancyExtractionError.llmError`. */
  MODEL_ERROR = 'model-error',
}
