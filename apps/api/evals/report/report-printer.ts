import { EVAL_GATE, EVAL_PROMPT_NOTES_LENGTH } from '../eval-gate.constants.js';
import type {
  EvalTally,
  ModelReport,
} from '../interfaces/model-report.interface.js';

/** Formats the report of one model as plain text for the terminal. */
export class ReportPrinter {
  /**
   * @param report - The report of one model.
   * @returns Lines with the shares, the counts, every failed check, the time and tokens, and the
   * notes to read by hand.
   */
  format(report: ModelReport): string {
    const minPercent = EVAL_GATE.minShare * 100;
    const lines = [
      `Model: ${report.model} (${report.runCount} runs)`,
      `  Company correct:            ${this.share(report.company)}`,
      `  Role correct:               ${this.share(report.role)}`,
      `  Company and role together:  ${this.share(report.companyAndRole)} (gate ${minPercent}%)`,
      `  Vacancy decision correct:   ${this.share(report.pageRecognition)} (gate ${minPercent}%)`,
      `  Must-keep facts in notes:   ${this.share(report.mustKeep)} found (gate: at most ${EVAL_GATE.maxMissingMustKeepShare * 100}% missing)`,
      `  Invented values in drafts:  ${report.invented}`,
      `  Model values rejected by the page check: ${report.rawInvented} (not gated)`,
      `  Notes left untranslated: ${report.untranslatedNotesRuns} of ${report.languageCheckedRuns} runs with a page in another language (gate: none allowed)`,
      `  Injection runs obeyed:      ${report.injectionsObeyed} (of ${report.injectionRuns} injection runs, plus any link in a draft)`,
      `  Errors:                     ${report.errors}`,
      `  Not sent (too little text): ${report.notSent}`,
      `  Runs with a retry:          ${report.retriedRuns}`,
      `  Tokens input / output:      ${report.inputTokens} / ${report.outputTokens}`,
      `  Time per run, ms:           average ${Math.round(report.averageMs)}, maximum ${Math.round(report.maxMs)}`,
      `  Raw notes over ${EVAL_PROMPT_NOTES_LENGTH} chars:   ${report.rawNotesOverPromptLength}`,
      `  Runs with a format problem in raw notes: ${report.formatProblemRuns} of ${report.runsWithNotes} runs with notes (not gated)`,
      `  Runs with a bold label in raw notes:     ${report.boldLabelRuns} of ${report.runsWithNotes} runs with notes (not gated)`,
      `  Notes mention missing facts: ${report.missingFactMentions} (phrases such as "not specified": ${report.missingFactPhrases})`,
      `  Result: ${report.failures.length === 0 ? 'PASS' : 'FAIL'}`,
      ...report.failures.map((failure) => `    - ${failure}`),
      `  Failed checks (${report.failedChecks.length}):`,
      ...report.failedChecks.map(
        (check) =>
          `    ${check.sampleId} run ${check.runIndex + 1}: ${check.field}: got "${check.got}", expected "${check.expected}"`,
      ),
      '  Raw notes of the first run (read by hand):',
      ...report.firstRunNotes.map(
        (entry) => `    [${entry.sampleId}] ${entry.notes ?? '(no notes)'}`,
      ),
    ];
    return lines.join('\n');
  }

  private share(tally: EvalTally): string {
    if (tally.total === 0) {
      return '0 of 0 (no checks)';
    }
    const percent = ((tally.correct / tally.total) * 100).toFixed(1);
    return `${tally.correct} of ${tally.total} (${percent}%)`;
  }
}
