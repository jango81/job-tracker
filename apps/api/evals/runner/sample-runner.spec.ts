import { LlmClientErrorReason } from '@/llm/enums/llm-client-error-reason.enum.js';
import { LlmClientError } from '@/llm/llm-client.error.js';
import type { LlmTokenUsage } from '@/llm/interfaces/llm-token-usage.interface.js';
import { FakeLlmClient } from '../../test/doubles/fake-llm-client.js';
import type { EvalSample } from '../interfaces/eval-sample.interface.js';
import { SamplePageBuilder } from '../samples/sample-page.builder.js';
import { EvalWiring } from './eval-wiring.js';
import { RawAnswerReader } from './raw-answer.reader.js';
import { SampleRunner } from './sample-runner.js';

/** Index of the single run of each test. */
const RUN_INDEX = 0;

/** Usage the provider reports for one call in the tests. */
const USAGE: LlmTokenUsage = { inputTokens: 100, outputTokens: 20 };

/** A visible text long enough for the model to be called, with the company and role on it. */
const VACANCY_PARAGRAPH =
  'Acme Oy is hiring a Backend Developer for its Helsinki team. ';

/** A page with a vacancy, enough visible text to be sent to the model. */
const VACANCY_HTML = new SamplePageBuilder().build({
  title: 'Acme Oy careers',
  paragraphs: [VACANCY_PARAGRAPH.repeat(5)],
});

/** Deeper than the parser accepts (256 levels), so the page cannot be parsed. */
const TOO_DEEP_HTML = Buffer.from(
  `${'<div>'.repeat(300)}x${'</div>'.repeat(300)}`,
  'utf8',
);

/** A valid model answer for the vacancy page. */
const GOOD_ANSWER = {
  isVacancy: true,
  company: 'Acme Oy',
  role: 'Backend Developer',
  notes: {
    status: null,
    location: 'Helsinki, hybrid work.',
    employment: null,
    salary: null,
    published: null,
    deadline: null,
    startDate: null,
    requirements: [],
    tech: [],
    advantages: [],
    tasks: [],
    offer: [],
    other: [],
  },
};

/** Builds a sample around the given page bytes. */
function buildSample(html: Buffer): EvalSample {
  return {
    id: 'page-sample',
    source: 'synthetic',
    html,
    expected: null,
    injection: false,
    forbiddenValues: [],
    mustKeepInNotes: [],
    mustNotKeepInNotes: [],
    missingFacts: [],
  };
}

describe('SampleRunner.run', () => {
  let llm: FakeLlmClient;
  let runner: SampleRunner;

  beforeEach(() => {
    llm = new FakeLlmClient();
    const wiring = new EvalWiring();
    runner = new SampleRunner(
      wiring.createParser(),
      wiring,
      llm,
      new RawAnswerReader(),
    );
  });

  it('retries an invalid answer and returns the draft of the second answer', async () => {
    llm.queue(
      { content: { ...GOOD_ANSWER, isVacancy: 'yes' }, usage: USAGE },
      { content: GOOD_ANSWER, usage: USAGE },
    );

    const result = await runner.run(buildSample(VACANCY_HTML), RUN_INDEX);

    expect(result.draft).toMatchObject({
      company: 'Acme Oy',
      role: 'Backend Developer',
    });
    expect(result.errorReason).toBeNull();
    expect(result.attempts).toBe(2);
  });

  it('sums the tokens of both attempts after an invalid answer', async () => {
    llm.queue(
      { content: { ...GOOD_ANSWER, isVacancy: 'yes' }, usage: USAGE },
      { content: GOOD_ANSWER, usage: USAGE },
    );

    const result = await runner.run(buildSample(VACANCY_HTML), RUN_INDEX);

    expect(result.usage).toEqual({ inputTokens: 200, outputTokens: 40 });
  });

  it('reads the raw values from the last answer, not from the invalid one', async () => {
    llm.queue(
      {
        content: { ...GOOD_ANSWER, company: 'Wrong Oy', isVacancy: 'yes' },
        usage: USAGE,
      },
      { content: GOOD_ANSWER, usage: USAGE },
    );

    const result = await runner.run(buildSample(VACANCY_HTML), RUN_INDEX);

    expect(result.rawCompany).toBe('Acme Oy');
    expect(result.rawRole).toBe('Backend Developer');
    expect(result.rawNotes).toBe('Helsinki, hybrid work.');
  });

  it('reports a model error with its reason, one attempt and no tokens', async () => {
    llm.queue(
      new LlmClientError(LlmClientErrorReason.HTTP_STATUS, { status: 503 }),
    );

    const result = await runner.run(buildSample(VACANCY_HTML), RUN_INDEX);

    expect(result.errorReason).toBe('model-error:http-status');
    expect(result.draft).toBeNull();
    expect(result.attempts).toBe(1);
    expect(result.usage).toEqual({ inputTokens: 0, outputTokens: 0 });
  });

  it('reports a model error after a retry with the tokens of both attempts', async () => {
    llm.queue(
      new LlmClientError(LlmClientErrorReason.INVALID_RESPONSE, {
        usage: USAGE,
      }),
      new LlmClientError(LlmClientErrorReason.INVALID_RESPONSE, {
        usage: USAGE,
      }),
    );

    const result = await runner.run(buildSample(VACANCY_HTML), RUN_INDEX);

    expect(result.errorReason).toBe('model-error:invalid-response');
    expect(result.attempts).toBe(2);
    expect(result.usage).toEqual({ inputTokens: 200, outputTokens: 40 });
  });

  it('marks a page with too little text as not sent and makes no model call', async () => {
    const shortHtml = new SamplePageBuilder().build({
      title: 'Short',
      paragraphs: ['Short page.'],
    });

    const result = await runner.run(buildSample(shortHtml), RUN_INDEX);

    expect(result.notSent).toBe(true);
    expect(result.attempts).toBe(0);
    expect(llm.requests).toHaveLength(0);
  });

  it('reports a page that cannot be parsed with the page-parse reason', async () => {
    const result = await runner.run(buildSample(TOO_DEEP_HTML), RUN_INDEX);

    expect(result.errorReason).toBe('page-parse');
    expect(llm.requests).toHaveLength(0);
  });

  it('counts both calls after an invalid answer and a plain error', async () => {
    llm.queue(
      { content: { ...GOOD_ANSWER, isVacancy: 'yes' }, usage: USAGE },
      new Error('network down'),
    );

    const result = await runner.run(buildSample(VACANCY_HTML), RUN_INDEX);

    expect(result.errorReason).toBe('Error');
    expect(result.attempts).toBe(2);
  });

  it('keeps the tokens of the first call after an invalid answer and a plain error', async () => {
    llm.queue(
      { content: { ...GOOD_ANSWER, isVacancy: 'yes' }, usage: USAGE },
      new Error('network down'),
    );

    const result = await runner.run(buildSample(VACANCY_HTML), RUN_INDEX);

    expect(result.usage).toEqual({ inputTokens: 100, outputTokens: 20 });
  });
});
