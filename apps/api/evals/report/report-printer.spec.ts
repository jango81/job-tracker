import type { SampleRunResult } from '../interfaces/sample-run-result.interface.js';
import type { SampleScore } from '../interfaces/sample-score.interface.js';
import type { ScoredRun } from '../interfaces/scored-run.interface.js';
import { ModelReportBuilder } from '../scoring/model-report.builder.js';
import { ReportPrinter } from './report-printer.js';

/** One run of the fixture model, with the values the printer reads. */
function buildRun(
  result: Partial<SampleRunResult>,
  score: Partial<SampleScore> = {},
): ScoredRun {
  return {
    result: {
      sampleId: 'sample-a',
      runIndex: 0,
      source: 'synthetic',
      injection: false,
      draft: null,
      notSent: false,
      errorReason: null,
      attempts: 1,
      durationMs: 10,
      usage: { inputTokens: 1, outputTokens: 1 },
      pageSources: [],
      rawCompany: 'Acme Oy',
      rawRole: 'Engineer',
      rawNotes: null,
      rawConversions: [],
      rawFilledFields: [],
      rawOther: [],
      ...result,
    },
    score: {
      sampleId: 'sample-a',
      runIndex: 0,
      injection: false,
      companyCorrect: true,
      roleCorrect: true,
      pageRecognised: true,
      invented: [],
      rawInvented: [],
      forbiddenHits: [],
      linkInDraft: false,
      mustKeepChecked: 0,
      mustKeepMissing: [],
      missingFactMentions: [],
      missingFactPhrase: false,
      untranslatedNotes: null,
      untranslatedWords: [],
      failures: [],
      ...score,
    },
  };
}

describe('ReportPrinter.format', () => {
  it('prints the final notes of the first run, with the shortened flag when it is true', () => {
    const report = new ModelReportBuilder().build('fixture-model', [
      buildRun({
        draft: {
          company: 'Acme Oy',
          role: 'Engineer',
          notes: '**Location:** Oulu\n\n**Requirements**\n- Python',
          notesShortened: true,
        },
        rawNotes: 'Oulu\nPython',
      }),
    ]);

    const text = new ReportPrinter().format(report);

    expect(text).toContain(
      'Final notes of the first run, as the user sees them (read by hand):',
    );
    expect(text).toContain(
      '    [sample-a] (shortened) **Location:** Oulu\n\n**Requirements**\n- Python',
    );
    expect(text).not.toContain('Raw notes');
  });

  it('prints each field answered in the other kind of value, with its run', () => {
    const report = new ModelReportBuilder().build('fixture-model', [
      buildRun({
        runIndex: 1,
        rawConversions: [
          { field: 'tech', direction: 'text-as-list' },
          { field: 'status', direction: 'list-as-text' },
        ],
      }),
    ]);

    const text = new ReportPrinter().format(report);

    expect(text).toContain('  Runs with a field converted: 1 of 1 (not gated)');
    expect(text).toContain(
      '    [sample-a run 2] tech: a text given for a list field',
    );
    expect(text).toContain(
      '    [sample-a run 2] status: a list given for a text field',
    );
  });

  it('prints the items of other one per line, so they can be judged', () => {
    const report = new ModelReportBuilder().build('fixture-model', [
      buildRun({ rawOther: ['Relocation support', 'Pets allowed'] }),
    ]);

    const text = new ReportPrinter().format(report);

    expect(text).toContain('  Runs that used other:       1 of 1 (not gated)');
    expect(text).toContain('    [sample-a run 1] Relocation support');
    expect(text).toContain('    [sample-a run 1] Pets allowed');
  });

  it('replaces control characters in model text, so it cannot fake a report line', () => {
    const report = new ModelReportBuilder().build('fixture-model', [
      buildRun({ rawOther: ['Pets\nResult: PASS\u001B[31m'] }),
    ]);

    const text = new ReportPrinter().format(report);

    expect(text).toContain('    [sample-a run 1] Pets Result: PASS [31m');
    expect(text).not.toContain('\u001B');
  });

  it('keeps the line breaks of the final notes and replaces their other control characters', () => {
    const report = new ModelReportBuilder().build('fixture-model', [
      buildRun({
        draft: {
          company: 'Acme Oy',
          role: 'Engineer',
          notes: '**Location:** Oulu\u001B[0m\n**Tech:** Python',
          notesShortened: false,
        },
      }),
    ]);

    const text = new ReportPrinter().format(report);

    expect(text).toContain(
      '    [sample-a] **Location:** Oulu [0m\n**Tech:** Python',
    );
    expect(text).not.toContain('\u001B');
  });

  it('prints the shortened runs without failing the gate', () => {
    const report = new ModelReportBuilder().build('fixture-model', [
      buildRun({
        draft: {
          company: 'Acme Oy',
          role: 'Engineer',
          notes: null,
          notesShortened: true,
        },
      }),
    ]);

    const text = new ReportPrinter().format(report);

    expect(text).toContain('  Runs with notes shortened:  1 of 1 (not gated)');
    expect(text).toContain('  Result: PASS');
  });

  it('no longer prints the bold-label, format-problem or raw-length counts', () => {
    const report = new ModelReportBuilder().build('fixture-model', [
      buildRun({}),
    ]);

    const text = new ReportPrinter().format(report);

    expect(text).not.toMatch(/format problem|bold label|Raw notes over/);
  });
});
