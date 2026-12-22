/**
 * Process-local FIFO lock per Executor address. Combined with per-plan EntryPoint nonce keys,
 * this serializes the stub→estimate→final→sign→send window so two builds never race the same
 * in-memory paymaster reservation bookkeeping; different plans still use independent on-chain nonces.
 */
const tails = new Map<string, Promise<unknown>>();

export async function withExecutorLock<T>(executor: string, run: () => Promise<T>): Promise<T> {
  const key = executor.toLowerCase();
  const previous = tails.get(key) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tracked = previous.catch(() => undefined).then(() => gate);
  tails.set(key, tracked);
  await previous.catch(() => undefined);
  try {
    return await run();
  } finally {
    release();
    if (tails.get(key) === tracked) tails.delete(key);
  }
}
