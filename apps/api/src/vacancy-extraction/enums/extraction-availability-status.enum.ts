/** Whether a user can use vacancy extraction now. */
export enum ExtractionAvailabilityStatus {
  /** The feature is configured and attempts are possible (the user may have none left). */
  AVAILABLE = 'available',
  /** No model is configured; the button is hidden and no quota is shown. */
  DISABLED = 'disabled',
  /** The application-wide daily limit is used up; a message is shown until midnight UTC. */
  UNAVAILABLE_TODAY = 'unavailable-today',
}
