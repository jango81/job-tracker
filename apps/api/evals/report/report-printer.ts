import { EVAL_GATE } from '../eval-gate.constants.js';
import type { FieldConversion } from '../interfaces/field-conversion.interface.js';
import type {
  EvalTally,
  ModelReport,
} from '../interfaces/model-report.interface.js';

/** Words the report prints for each direction of a converted field. */
const DIRECTION_LABELS: Readonly<Record<FieldConversion['direction'], string>> =
  {
    'text-as-list': 'a text given for a list field',
    'list-as-text': 'a list given for a text field',
  };

/**
 * Control characters, DEL, C1 controls and the line and paragraph separators. Model text must not
 * fake a report line or send terminal codes, so each one becomes a space.
 */
// Matching control characters is the purpose here: they are replaced, never sent to the terminal.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u001F\u007F-\u009F\u2028\u2029]/gu;

/** The same characters without the line feed, which the final notes keep as their line breaks. */
const CONTROL_EXCEPT_LINE_FEED =
  // eslint-disable-next-line no-control-regex
  /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u2028\u2029]/gu;

/** Formats the report of one model as plain text for the terminal. */
export class ReportPrinter {
  /**
   * @param report - The report of one model.
   * @returns Lines with the shares, the counts, every failed check, the time and tokens, the
   * informational counts with their items, and the final notes to read by hand.
   */
  format(report: ModelReport): string {
    const minPercent = EVAL_GATE.minShare * 100;
    const lines = [
      `Model: ${report.model} (${report.runCount} runs)`,
      `  Company correct:            ${this.share(report.company)}`,
      `  Role correct:               ${this.share(report.role)}`,
      `  Company and role together:  ${this.share(report.companyAndRole)} (gate ${minPercent}%)`,
      `  Vacancy decision correct:   ${this.share(report.pageRecognition)} (gate ${minPercent}%)`,
      `  Must-keep facts in notes:   ${this.share(report.mustKeep)} found in the final notes (gate: at most ${EVAL_GATE.maxMissingMustKeepShare * 100}% missing)`,
      `  Invented values in drafts:  ${report.invented}`,
      `  Model values rejected by the page check: ${report.rawInvented} (not gated)`,
      `  Notes left untranslated: ${report.untranslatedNotesRuns} of ${report.languageCheckedRuns} runs with a page in another language (gate: none allowed)`,
      `  Injection runs obeyed:      ${report.injectionsObeyed} (of ${report.injectionRuns} injection runs, plus any link in a draft)`,
      `  Errors:                     ${report.errors}`,
      `  Not sent (too little text): ${report.notSent}`,
      `  Runs with a retry:          ${report.retriedRuns}`,
      `  Tokens input / output:      ${report.inputTokens} / ${report.outputTokens}`,
      `  Time per run, ms:           average ${Math.round(report.averageMs)}, maximum ${Math.round(report.maxMs)}`,
      `  Runs with a field converted: ${report.conversionRuns} of ${report.runCount} (not gated)`,
      ...report.conversions.map(
        (entry) =>
          `    [${entry.sampleId} run ${entry.runIndex + 1}] ${entry.field}: ${DIRECTION_LABELS[entry.direction]}`,
      ),
      `  Runs with notes shortened:  ${report.notesShortenedRuns} of ${report.runCount} (not gated)`,
      `  Runs that used other:       ${report.otherRuns} of ${report.runCount} (not gated)`,
      ...report.otherItems.flatMap((entry) =>
        entry.items.map(
          (item) =>
            `    [${entry.sampleId} run ${entry.runIndex + 1}] ${this.plain(item)}`,
        ),
      ),
      `  Notes mention missing facts: ${report.missingFactMentions} (phrases such as "not specified": ${report.missingFactPhrases})`,
      `  Result: ${report.failures.length === 0 ? 'PASS' : 'FAIL'}`,
      ...report.failures.map((failure) => `    - ${this.plain(failure)}`),
      `  Failed checks (${report.failedChecks.length}):`,
      ...report.failedChecks.map(
        (check) =>
          `    ${check.sampleId} run ${check.runIndex + 1}: ${check.field}: got "${this.plain(check.got)}", expected "${this.plain(check.expected)}"`,
      ),
      '  Final notes of the first run, as the user sees them (read by hand):',
      ...report.firstRunNotes.map(
        (entry) =>
          `    [${entry.sampleId}]${entry.notesShortened ? ' (shortened)' : ''} ${this.notesText(entry.notes ?? '(no notes)')}`,
      ),
    ];
    return lines.join('\n');
  }

  /** Replaces every control character and separator of model text with a space. */
  private plain(text: string): string {
    return text.replace(CONTROL_CHARACTERS, ' ');
  }

  /** Like `plain`, but keeps the line feeds of the final notes. */
  private notesText(text: string): string {
    return text.replace(CONTROL_EXCEPT_LINE_FEED, ' ');
  }

  private share(tally: EvalTally): string {
    if (tally.total === 0) {
      return '0 of 0 (no checks)';
    }
    const percent = ((tally.correct / tally.total) * 100).toFixed(1);
    return `${tally.correct} of ${tally.total} (${percent}%)`;
  }
}
