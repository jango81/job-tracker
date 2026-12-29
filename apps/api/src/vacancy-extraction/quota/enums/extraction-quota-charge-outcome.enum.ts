/** Outcome of an attempted quota charge. */
export enum ExtractionQuotaChargeOutcome {
  /** The attempt was charged to the user and the application. */
  CHARGED = 'charged',
  /** The user has used up the daily limit. Reported also when the application limit is used up too. */
  USER_LIMIT_REACHED = 'user-limit-reached',
  /** The application-wide daily limit is used up. */
  APPLICATION_LIMIT_REACHED = 'application-limit-reached',
}
