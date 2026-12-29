import { LlmResponseParser } from '@/llm/llm-response.parser.js';
import { LLM_REQUEST } from '@/llm/llm.constants.js';
import { OpenAiCompatibleClient } from '@/llm/openai-compatible.client.js';
import type { EvalSettings } from '../interfaces/eval-settings.interface.js';
import type { EvalSample } from '../interfaces/eval-sample.interface.js';
import type { ModelReport } from '../interfaces/model-report.interface.js';
import type { ScoredRun } from '../interfaces/scored-run.interface.js';
import {
  EVAL_CONCURRENCY,
  EVAL_RUNS_PER_SAMPLE,
} from '../eval-gate.constants.js';
import { ModelReportBuilder } from '../scoring/model-report.builder.js';
import { NotesLanguageChecker } from '../scoring/notes-language.checker.js';
import { SampleScorer } from '../scoring/sample-scorer.js';
import { TextMatcher } from '../scoring/text-matcher.js';
import { ConcurrencyPool } from './concurrency-pool.js';
import { EvalWiring } from './eval-wiring.js';
import { RawAnswerReader } from './raw-answer.reader.js';
import { SampleRunner } from './sample-runner.js';

/** One sample and the number of the run, the unit of work of the pool. */
interface RunTask {
  readonly sample: EvalSample;
  readonly runIndex: number;
}

/** Runs every sample of one model through the real client and returns its report. */
export class ModelEvaluation {
  private readonly wiring = new EvalWiring();
  private readonly scorer = new SampleScorer(
    new TextMatcher(),
    new NotesLanguageChecker(),
  );
  private readonly reports = new ModelReportBuilder();

  /** @param settings - Key, base URL and extra body shared by every model. */
  constructor(private readonly settings: EvalSettings) {}

  /**
   * @param model - The model to measure; the base URL and key are the shared settings.
   * @param samples - Every sample of the eval set.
   * @returns The report of the model, with the gate failures.
   */
  async run(
    model: string,
    samples: readonly EvalSample[],
  ): Promise<ModelReport> {
    const client = new OpenAiCompatibleClient(
      {
        apiKey: this.settings.apiKey,
        baseUrl: this.settings.baseUrl,
        model,
        extraBody: this.settings.extraBody,
        timeoutMs: LLM_REQUEST.TIMEOUT_MS,
      },
      new LlmResponseParser(),
    );
    const runner = new SampleRunner(
      this.wiring.createParser(),
      this.wiring,
      client,
      new RawAnswerReader(),
    );
    const tasks = samples.flatMap((sample) =>
      Array.from({ length: EVAL_RUNS_PER_SAMPLE }, (_, runIndex) => ({
        sample,
        runIndex,
      })),
    );
    const runs = await new ConcurrencyPool(EVAL_CONCURRENCY).map(
      tasks,
      (task) => this.scoreRun(runner, task),
    );
    return this.reports.build(model, runs);
  }

  /** Runs one task and scores it. */
  private async scoreRun(
    runner: SampleRunner,
    task: RunTask,
  ): Promise<ScoredRun> {
    const result = await runner.run(task.sample, task.runIndex);
    return { result, score: this.scorer.score(task.sample, result) };
  }
}
