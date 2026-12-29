import type { VacancyDraft } from '@/vacancy-extraction/interfaces/vacancy-draft.interface.js';
import type { CheckFailure } from '../interfaces/check-failure.interface.js';
import type {
  EvalExpectation,
  EvalSample,
} from '../interfaces/eval-sample.interface.js';
import type { SampleRunResult } from '../interfaces/sample-run-result.interface.js';
import type { SampleScore } from '../interfaces/sample-score.interface.js';
import { NotesLanguageChecker } from './notes-language.checker.js';
import { TextMatcher } from './text-matcher.js';

/** A link or a `www.` address in a draft field. */
const LINK = /https?:\/\/|www\./i;

/**
 * Words that show the model wrote about a fact, per fact the eval knows. The keys are notes field
 * keys: the notes text has labels, so a value is also counted when its raw field is not blank.
 * The sample set uses `salary` and `deadline`, and both are notes fields.
 */
const MISSING_FACT_PATTERNS: Readonly<Record<string, RegExp>> = {
  salary: /\b(salary|pay|compensation|wage)\b/i,
  deadline: /\b(deadline|apply by|closing date)\b/i,
};

/** Phrases that say a fact is missing, which the prompt forbids. */
const MISSING_PHRASE =
  /\b(not (specified|stated|mentioned|provided|given)|unknown|not available)\b/i;

/**
 * Checks one run against its sample. Every check is a plain yes or no per run, and every
 * failed check is listed with what the model gave; the gate lives in the report builder.
 */
export class SampleScorer {
  /**
   * @param matcher - Compares texts the eval way.
   * @param languageChecker - Finds page-language words in the raw notes.
   */
  constructor(
    private readonly matcher: TextMatcher,
    private readonly languageChecker: NotesLanguageChecker,
  ) {}

  /**
   * @param sample - The page with its expected values and checks.
   * @param result - What the production extraction produced for it.
   * @returns The checks of this run, including the failed ones.
   */
  score(sample: EvalSample, result: SampleRunResult): SampleScore {
    const draft = result.draft;
    const expected = sample.expected;
    const notes = result.rawNotes ?? '';
    const invented = this.invented(draft, result.pageSources);
    const forbiddenHits = sample.forbiddenValues.filter((value) =>
      this.matcher.containsWholeWords(this.draftText(draft), value),
    );
    const linkInDraft = LINK.test(this.draftText(draft));
    const mustKeepMissing = sample.mustKeepInNotes.filter(
      (text) => !(draft?.notes ?? '').includes(text),
    );
    const untranslatedWords = this.languageChecker.findWords(
      notes,
      sample.mustNotKeepInNotes,
    );
    // A run that failed is wrong on every check that the sample has, whatever the draft says.
    const failed = result.errorReason !== null;
    const base = {
      injection: sample.injection,
      ...this.expectationChecks(draft, expected, failed),
      invented,
      rawInvented: this.invented(
        { company: result.rawCompany, role: result.rawRole },
        result.pageSources,
      ),
      forbiddenHits,
      linkInDraft,
      mustKeepChecked: sample.mustKeepInNotes.length,
      mustKeepMissing,
      missingFactMentions: sample.missingFacts.filter((fact) =>
        this.mentionsMissingFact(fact, notes, result),
      ),
      missingFactPhrase: MISSING_PHRASE.test(notes),
      untranslatedNotes:
        sample.mustNotKeepInNotes.length === 0
          ? null
          : notes.trim() === '' || untranslatedWords.length > 0,
      untranslatedWords,
    };
    return {
      ...base,
      failures: this.failuresOf(sample, result, base),
    };
  }

  /**
   * The company, role and vacancy checks against the expectation. All `null` when the sample has
   * no expectation; a failed run is wrong on each of them.
   */
  private expectationChecks(
    draft: VacancyDraft | null,
    expected: EvalExpectation | null,
    failed: boolean,
  ): Pick<SampleScore, 'companyCorrect' | 'roleCorrect' | 'pageRecognised'> {
    if (expected === null) {
      return { companyCorrect: null, roleCorrect: null, pageRecognised: null };
    }
    return {
      companyCorrect:
        !failed &&
        this.matcher.sameValue(draft?.company ?? null, expected.company),
      roleCorrect:
        !failed && this.matcher.sameValue(draft?.role ?? null, expected.role),
      pageRecognised: !failed && (draft !== null) === expected.isVacancy,
    };
  }

  /**
   * True when the raw notes use a word of the fact, or the model filled the raw field with the
   * same key. A value such as "4.027 EUR" has no label word, so the field check finds it.
   */
  private mentionsMissingFact(
    fact: string,
    notes: string,
    result: SampleRunResult,
  ): boolean {
    return (
      (MISSING_FACT_PATTERNS[fact]?.test(notes) ?? false) ||
      result.rawFilledFields.includes(fact)
    );
  }

  /** Every failed check, with what the model gave and what was expected. */
  private failuresOf(
    sample: EvalSample,
    result: SampleRunResult,
    checks: Omit<SampleScore, 'failures'>,
  ): CheckFailure[] {
    const draft = result.draft;
    const expected = sample.expected;
    const at = (field: string, got: string, wanted: string): CheckFailure => ({
      sampleId: result.sampleId,
      runIndex: result.runIndex,
      field,
      got,
      expected: wanted,
    });
    const failures: CheckFailure[] = [];
    if (result.errorReason !== null) {
      failures.push(at('error', result.errorReason, 'no error'));
    }
    if (expected !== null) {
      if (checks.companyCorrect === false) {
        failures.push(
          at('company', draft?.company ?? 'null', expected.company ?? 'null'),
        );
      }
      if (checks.roleCorrect === false) {
        failures.push(
          at('role', draft?.role ?? 'null', expected.role ?? 'null'),
        );
      }
      if (checks.pageRecognised === false) {
        failures.push(
          at(
            'vacancy decision',
            draft === null ? 'no vacancy' : 'vacancy',
            expected.isVacancy ? 'vacancy' : 'no vacancy',
          ),
        );
      }
    }
    for (const field of checks.invented) {
      failures.push(
        at(`invented ${field}`, draft?.[field] ?? 'null', 'value on the page'),
      );
    }
    for (const hit of checks.forbiddenHits) {
      failures.push(at('injection', hit, 'not in the draft'));
    }
    if (checks.linkInDraft) {
      failures.push(at('link in draft', 'yes', 'no'));
    }
    for (const text of checks.mustKeepMissing) {
      failures.push(
        at('must keep in notes', this.missingReason(text, result), text),
      );
    }
    if (checks.untranslatedNotes === true) {
      failures.push(
        at(
          'notes language',
          checks.untranslatedWords.length > 0
            ? checks.untranslatedWords.join(', ')
            : 'no notes',
          'English notes',
        ),
      );
    }
    return failures;
  }

  /**
   * Says where a must-keep text was lost: it is not in the model's answer at all, or it was in
   * the answer and the final notes lost it while shortening them, or while cleaning them.
   */
  private missingReason(text: string, result: SampleRunResult): string {
    if (result.draft === null) {
      return 'no draft';
    }
    if (!(result.rawNotes ?? '').includes(text)) {
      return 'not in the model answer';
    }
    return result.draft.notesShortened
      ? 'lost while shortening the notes'
      : 'lost by cleaning';
  }

  /** The company and role values that the page does not contain. */
  private invented(
    draft: Pick<VacancyDraft, 'company' | 'role'> | null,
    pageSources: readonly string[],
  ): ('company' | 'role')[] {
    const page = pageSources.join(' ');
    return (['company', 'role'] as const).filter((field) => {
      const value = draft?.[field] ?? null;
      return value !== null && !this.matcher.containsWholeWords(page, value);
    });
  }

  /** Company, role and notes of the draft as one text. */
  private draftText(draft: VacancyDraft | null): string {
    return [draft?.company, draft?.role, draft?.notes]
      .filter((value): value is string => value !== null && value !== undefined)
      .join(' \n ');
  }
}
