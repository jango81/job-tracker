import { RunProgress } from './run-progress.js';

/** Usage of one provider report in the tests. */
const FIRST_USAGE = { inputTokens: 100, outputTokens: 20 };

/** Usage of a second provider report in the tests. */
const SECOND_USAGE = { inputTokens: 30, outputTokens: 5 };

describe('RunProgress', () => {
  it('counts two attempts and sums the tokens of their usage', () => {
    const progress = new RunProgress();

    progress.attemptStarted();
    progress.usageReported(FIRST_USAGE);
    progress.attemptStarted();
    progress.usageReported(SECOND_USAGE);

    expect(progress.attemptCount()).toBe(2);
    expect(progress.totalUsage()).toEqual({
      inputTokens: 130,
      outputTokens: 25,
    });
  });

  it('reports zero attempts and zero tokens before anything happens', () => {
    const progress = new RunProgress();

    expect(progress.attemptCount()).toBe(0);
    expect(progress.totalUsage()).toEqual({ inputTokens: 0, outputTokens: 0 });
  });
});
