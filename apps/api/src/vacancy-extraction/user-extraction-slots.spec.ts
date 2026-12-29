import { ExtractionAlreadyRunningException } from './exceptions/extraction-already-running.exception.js';
import { UserExtractionSlots } from './user-extraction-slots.js';

const USER_ID = 'user-1';
const OTHER_USER_ID = 'user-2';
const FAILURE = new Error('task failed');

const noop = (): void => undefined;

/** A task whose end the test decides. */
function controllableTask() {
  let finish: () => void = noop;
  const promise = new Promise<void>((resolve) => {
    finish = resolve;
  });
  return { run: () => promise, finish };
}

describe('UserExtractionSlots.run', () => {
  let slots: UserExtractionSlots;

  beforeEach(() => {
    slots = new UserExtractionSlots();
  });

  it('resolves with the value of the task for a user who has no task running', async () => {
    await expect(slots.run(USER_ID, async () => 'done')).resolves.toBe('done');
  });

  it('refuses a second task of the same user while the first is running, and does not call it', async () => {
    const first = controllableTask();
    const running = slots.run(USER_ID, first.run);
    const second = vi.fn(async () => 'second');

    await expect(slots.run(USER_ID, second)).rejects.toBeInstanceOf(
      ExtractionAlreadyRunningException,
    );

    expect(second).not.toHaveBeenCalled();
    first.finish();
    await running;
  });

  it('refuses the second of two tasks started in the same tick', async () => {
    const first = controllableTask();
    const running = slots.run(USER_ID, first.run);

    await expect(
      slots.run(USER_ID, async () => 'second'),
    ).rejects.toBeInstanceOf(ExtractionAlreadyRunningException);

    first.finish();
    await running;
  });

  it('frees the slot when the first task ends, so the next task of the user runs', async () => {
    await slots.run(USER_ID, async () => 'first');

    await expect(slots.run(USER_ID, async () => 'next')).resolves.toBe('next');
  });

  it('frees the slot after a task that failed, and rethrows its error unchanged', async () => {
    await expect(
      slots.run(USER_ID, async () => {
        throw FAILURE;
      }),
    ).rejects.toBe(FAILURE);

    await expect(slots.run(USER_ID, async () => 'next')).resolves.toBe('next');
  });

  it('does not affect other users', async () => {
    const first = controllableTask();
    const running = slots.run(USER_ID, first.run);

    await expect(slots.run(OTHER_USER_ID, async () => 'other')).resolves.toBe(
      'other',
    );

    first.finish();
    await running;
  });

  it('after the first run ended, a second one holds the slot and a third is refused', async () => {
    await slots.run(USER_ID, async () => 'first');
    const second = controllableTask();
    const holding = slots.run(USER_ID, second.run);
    const third = vi.fn(async () => 'third');

    await expect(slots.run(USER_ID, third)).rejects.toBeInstanceOf(
      ExtractionAlreadyRunningException,
    );

    expect(third).not.toHaveBeenCalled();
    second.finish();
    await holding;
  });
});
