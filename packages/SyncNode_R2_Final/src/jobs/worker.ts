import type { ExecutionResult } from "../types.js";
import type { ExecutionJob, JobQueue } from "./queue.js";

export interface WorkerExecutor {
  execute(operationId: string): Promise<ExecutionResult>;
  reconcile(operationId: string): Promise<ExecutionResult>;
}

export interface WorkerOptions {
  pollIntervalMs: number;
  batchSize: number;
  /** Must exceed the executor's receipt wait so a live job is never re-leased. */
  leaseMs: number;
  maxAttempts: number;
  retryBaseMs: number;
  retryMaxMs: number;
  reconcileDelayMs: number;
  now: () => number;
  onError: (error: unknown, job?: ExecutionJob) => void;
}

export const DEFAULT_WORKER_OPTIONS: WorkerOptions = {
  pollIntervalMs: 5_000,
  batchSize: 10,
  leaseMs: 5 * 60_000,
  maxAttempts: 5,
  retryBaseMs: 30_000,
  retryMaxMs: 30 * 60_000,
  reconcileDelayMs: 60_000,
  now: () => Date.now(),
  onError: (error, job) => console.error("[worker]", job?.operationId ?? "", error),
};

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Drains execution jobs through the same UnifiedExecutor path as the HTTP API. It never creates
 * operations: every job references a request recorded by the authenticated internal service.
 * Jobs run one at a time because they share a single relayer nonce sequence — run one worker per
 * relayer key.
 */
export class ExecutionWorker {
  private readonly options: WorkerOptions;
  private running = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private inFlight: Promise<void> | undefined;

  constructor(
    private readonly queue: JobQueue,
    private readonly executor: WorkerExecutor,
    options: Partial<WorkerOptions> = {},
  ) {
    this.options = { ...DEFAULT_WORKER_OPTIONS, ...options };
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.scheduleTick(0);
  }

  /** Stops polling and waits for the job in progress; no tick is scheduled afterwards. */
  async stop(): Promise<void> {
    this.running = false;
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
    await this.inFlight;
  }

  /** Claims one batch and processes it. Returns the number of jobs handled. */
  async runOnce(): Promise<number> {
    const jobs = await this.queue.claim(this.options.batchSize, this.options.leaseMs);
    for (const job of jobs) {
      await this.handle(job);
    }
    return jobs.length;
  }

  private scheduleTick(delayMs: number): void {
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.inFlight = this.tick().finally(() => {
        this.inFlight = undefined;
      });
    }, delayMs);
  }

  private async tick(): Promise<void> {
    let handled = 0;
    try {
      handled = await this.runOnce();
    } catch (error) {
      this.options.onError(error);
    }
    if (this.running) {
      this.scheduleTick(handled >= this.options.batchSize ? 0 : this.options.pollIntervalMs);
    }
  }

  private backoffMs(attempts: number): number {
    return Math.min(this.options.retryBaseMs * 2 ** attempts, this.options.retryMaxMs);
  }

  private at(delayMs: number): Date {
    return new Date(this.options.now() + delayMs);
  }

  private async handle(job: ExecutionJob): Promise<void> {
    let outcome: ExecutionResult;
    try {
      outcome =
        job.phase === "EXECUTE"
          ? await this.executor.execute(job.operationId)
          : await this.executor.reconcile(job.operationId);
    } catch (error) {
      this.options.onError(error, job);
      await this.retryAfterError(job, describe(error));
      return;
    }
    await this.settle(job, outcome);
  }

  private async retryAfterError(job: ExecutionJob, error: string): Promise<void> {
    // Reconcile only reads chain state, so it keeps retrying; a dead reconcile would strand
    // a reservation that the chain may still settle.
    if (job.phase === "EXECUTE" && job.attempts + 1 >= this.options.maxAttempts) {
      await this.queue.fail(job.jobId, "ERROR", error);
      return;
    }
    await this.queue.reschedule(job.jobId, {
      phase: job.phase,
      runAt: this.at(this.backoffMs(job.attempts)),
      lastStatus: "ERROR",
      error,
      countAttempt: job.phase === "EXECUTE",
    });
  }

  private async settle(job: ExecutionJob, outcome: ExecutionResult): Promise<void> {
    const { status } = outcome;
    if (status === "CONFIRMED") {
      await this.queue.complete(job.jobId, status);
      return;
    }
    if (status === "UNKNOWN" || status === "SUBMITTED" || status === "RESERVED") {
      await this.queue.reschedule(job.jobId, {
        phase: "RECONCILE",
        runAt: this.at(this.options.reconcileDelayMs),
        lastStatus: status,
        ...(outcome.error !== undefined ? { error: outcome.error } : {}),
        countAttempt: false,
      });
      return;
    }
    if (status === "FAILED") {
      const error = outcome.error ?? "Execution failed";
      if (job.attempts + 1 >= this.options.maxAttempts) {
        await this.queue.fail(job.jobId, status, error);
        return;
      }
      await this.queue.reschedule(job.jobId, {
        phase: "EXECUTE",
        runAt: this.at(this.backoffMs(job.attempts)),
        lastStatus: status,
        error,
        countAttempt: true,
      });
      return;
    }

    // REJECTED by policy.
    const error = outcome.error ?? "Rejected";
    if (job.phase === "EXECUTE" && outcome.code === "DUPLICATE") {
      // An execution row already exists (e.g. crash after broadcast): settle it, never re-send.
      await this.queue.reschedule(job.jobId, {
        phase: "RECONCILE",
        runAt: this.at(0),
        lastStatus: status,
        error,
        countAttempt: false,
      });
      return;
    }
    if (job.phase === "RECONCILE" && outcome.code === "NOT_FOUND") {
      // Crashed before reserving: nothing was broadcast, so executing is safe.
      await this.queue.reschedule(job.jobId, {
        phase: "EXECUTE",
        runAt: this.at(0),
        lastStatus: status,
        error,
        countAttempt: false,
      });
      return;
    }
    await this.queue.fail(job.jobId, status, error);
  }
}
