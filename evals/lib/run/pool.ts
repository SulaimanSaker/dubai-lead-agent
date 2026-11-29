/** Running many cases with limits: at most N at once, and a wall-clock ceiling per case. */

export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`case wall-clock ceiling of ${ms / 1000}s reached`)),
      ms,
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** A small worker pool: at most `concurrency` jobs in flight. */
export async function runPool<T>(
  jobs: T[],
  concurrency: number,
  run: (job: T) => Promise<void>,
): Promise<void> {
  const queue = [...jobs];
  await Promise.all(
    Array.from({ length: Math.max(1, concurrency) }, async () => {
      for (let job = queue.shift(); job; job = queue.shift()) await run(job);
    }),
  );
}
