export class SerialTransactionExecutor {
  private tail: Promise<void> = Promise.resolve();

  run<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.tail.then(operation);
    this.tail = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }
}

export interface SubmitOnceOptions<Hash, Receipt> {
  submit: () => Promise<Hash>;
  waitForReceipt: (hash: Hash) => Promise<Receipt>;
  receiptAttempts?: number;
  retryDelayMs?: number;
  onHash?: (hash: Hash) => void | Promise<void>;
}

export class SubmittedTransactionUnresolvedError<Hash> extends Error {
  constructor(
    public readonly transactionHash: Hash,
    detail?: string
  ) {
    super(
      `Transaction ${String(transactionHash)} was submitted but its receipt could not be confirmed` +
      (detail ? `: ${detail}` : '')
    );
    this.name = 'SubmittedTransactionUnresolvedError';
  }
}

export async function submitOnceAndWait<Hash, Receipt>(
  options: SubmitOnceOptions<Hash, Receipt>
): Promise<{ hash: Hash; receipt: Receipt }> {
  const hash = await options.submit();
  await options.onHash?.(hash);

  const attempts = options.receiptAttempts ?? 3;
  const retryDelayMs = options.retryDelayMs ?? 1_000;
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const receipt = await options.waitForReceipt(hash);
      return { hash, receipt };
    } catch (error) {
      lastError = error;
      if (attempt < attempts) {
        await new Promise(resolve => setTimeout(resolve, retryDelayMs * attempt));
      }
    }
  }

  const detail = lastError instanceof Error ? `: ${lastError.message}` : '';
  throw new SubmittedTransactionUnresolvedError(
    hash,
    detail ? detail.slice(2) : undefined
  );
}
