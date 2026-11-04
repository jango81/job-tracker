/**
 * Resolves or rejects like `promise`, but rejects once `ms` milliseconds pass first.
 * The timer is always cleared, so it never keeps the process alive.
 *
 * @param promise - The operation to wait for.
 * @param ms - Time limit in milliseconds.
 * @returns The value of `promise` if it settles in time.
 * @throws Error `operation timed out` when the limit is reached.
 */
export async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('operation timed out')), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
