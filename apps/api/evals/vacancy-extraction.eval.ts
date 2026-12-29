import { beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { EvalSettingsReader } from './eval-settings.reader.js';
import type { EvalSample } from './interfaces/eval-sample.interface.js';
import { ModelEvaluation } from './runner/model-evaluation.js';
import { ReportPrinter } from './report/report-printer.js';
import { RealPageLoader } from './samples/real-page.loader.js';
import { SampleSelector } from './samples/sample-selector.js';
import { SyntheticSampleSet } from './samples/synthetic-sample-set.js';

/**
 * Manual eval of the vacancy extraction with real models. It is not part of `test` or CI: run
 * `pnpm --filter @job-tracker/api eval:vacancies` with `LLM_API_KEY`, `LLM_BASE_URL` and
 * `LLM_EVAL_MODELS` (or `LLM_MODEL`) set in the environment, and optionally `LLM_EVAL_SAMPLES`
 * to run only some samples by id. Each model fails the run when a gate line fails: company and
 * role, the vacancy decision, must-keep facts (missing from the final notes), notes left in the
 * page language, an invented value, or an obeyed injection. The report also prints, without a
 * gate, the fields that were answered in the other kind of value, the runs whose notes were
 * shortened, the items of `other`, and the final notes of the first run.
 */

/** Generous limit for the whole run of one model: samples, two runs each, a few at a time. */
const MODEL_TIMEOUT_MS = 30 * 60_000;

const settingsResult = new EvalSettingsReader().read(process.env);

describe('vacancy extraction eval', () => {
  if (!settingsResult.ok) {
    it('has the LLM settings it needs', () => {
      expect.fail(settingsResult.message);
    });
    return;
  }
  const settings = settingsResult.settings;
  const evaluation = new ModelEvaluation(settings);
  let samples: EvalSample[] = [];

  beforeAll(async () => {
    const real = await new RealPageLoader().load(
      fileURLToPath(new URL('./pages', import.meta.url)),
    );
    const all = [...new SyntheticSampleSet().samples(), ...real];
    samples = new SampleSelector().select(all, settings.sampleIds);
  });

  for (const model of settings.models) {
    it(
      `passes the gate for ${model}`,
      async () => {
        const report = await evaluation.run(model, samples);

        console.log(`\n${new ReportPrinter().format(report)}\n`);
        expect(report.failures, `${model} did not pass the eval gate`).toEqual(
          [],
        );
      },
      MODEL_TIMEOUT_MS,
    );
  }
});
