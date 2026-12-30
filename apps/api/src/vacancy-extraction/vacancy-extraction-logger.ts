import { Injectable, Logger } from '@nestjs/common';
import { ExtractionLogResult } from './enums/extraction-log-result.enum.js';
import type { VacancyExtractionRecord } from './vacancy-extraction-record.js';

/**
 * Writes the one log line of a vacancy extraction request: `info`, or `warn` for a model
 * failure. The fields are the user id, the host of the link, the result, the counts and the
 * machine-readable model failure fields, and what happened to the logo. It never holds page
 * text, the draft, the prompt, the full link, the API key, or the logo's address or key.
 * Logging never changes the outcome of a request.
 */
@Injectable()
export class VacancyExtractionLogger {
  private readonly logger = new Logger(VacancyExtractionLogger.name);

  /**
   * @param userId - Owner of the request.
   * @param record - What happened in the request.
   * @param durationMs - Time from the start of the request to its end.
   */
  write(
    userId: string,
    record: VacancyExtractionRecord,
    durationMs: number,
  ): void {
    try {
      const summary = record.summary();
      const entry = {
        msg: 'vacancy extraction',
        userId,
        ...summary,
        durationMs,
      };
      // A model failure is usually a configuration problem (key, balance, model name) that an
      // operator must fix, so it is written as a warning.
      if (summary.result === ExtractionLogResult.MODEL_FAILED) {
        this.logger.warn(entry);
      } else {
        this.logger.log(entry);
      }
    } catch {
      // Intentionally ignored: a failing logger must not change the response.
    }
  }
}
