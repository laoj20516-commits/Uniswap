import { afterEach, describe, expect, it, vi } from "vitest";
import type { ExecutionJob, JobQueue } from "../src/jobs/queue.js";
import { ExecutionWorker, type WorkerExecutor } from "../src/jobs/worker.js";
import type { ExecutionResult } from "../src/types.js";
import { operationId } from "./fixtures.js";

const NOW = 1_700_000_000_000;
const OP = operationId("job-op");

function job(overrides: Partial<ExecutionJob> = {}): ExecutionJob {
  return { jobId: "1", operationId: OP, phase: "EXECUTE", attempts: 0, ...overrides };
}

function outcome(partial: Omit<ExecutionResult, "strategy" | "success"> & { success?: boolean }): ExecutionResult {
  return { success: partial.status === "CONFIRMED", strategy: "RELAYER", ...partial };
}

function makeQueue(jobs: ExecutionJob[] = []) {
  return {
    claim: vi.fn<JobQueue["claim"]>().mockResolvedValueOnce(jobs).mockResolvedValue([]),
    complete: vi.fn<JobQueue["complete"]>().mockResolvedValue(undefined),
    reschedule: vi.fn<JobQueue["reschedule"]>().mockResolvedValue(undefined),
    fail: vi.fn<JobQueue["fail"]>().mockResolvedValue(undefined),
  } satisfies JobQueue;
}

function makeExecutor(result?: ExecutionResult) {
  return {
    execute: vi.fn<WorkerExecutor["execute"]>().mockResolvedValue(result ?? outcome({ status: "CONFIRMED" })),
    reconcile: vi.fn<WorkerExecutor["reconcile"]>().mockResolvedValue(result ?? outcome({ status: "CONFIRMED" })),
  } satisfies WorkerExecutor;
}

const options = {
  now: () => NOW,
  maxAttempts: 3,
  retryBaseMs: 1_000,
  retryMaxMs: 10_000,
  reconcileDelayMs: 60_000,
  onError: () => {},
};

async function runWith(j: ExecutionJob, result: ExecutionResult) {
  const queue = makeQueue([j]);
  const executor = makeExecutor(result);
  await new ExecutionWorker(queue, executor, options).runOnce();
  return { queue, executor };
}

describe("ExecutionWorker job transitions", () => {
  it("completes a job once the pull is confirmed", async () => {
    const { queue, executor } = await runWith(job(), outcome({ status: "CONFIRMED" }));
    expect(executor.execute).toHaveBeenCalledWith(OP);
    expect(queue.complete).toHaveBeenCalledWith("1", "CONFIRMED");
  });

  it("moves an UNKNOWN broadcast to reconciliation instead of re-sending", async () => {
    const { queue } = await runWith(job(), outcome({ status: "UNKNOWN", error: "timeout" }));
    expect(queue.reschedule).toHaveBeenCalledWith("1", {
      phase: "RECONCILE",
      runAt: new Date(NOW + 60_000),
      lastStatus: "UNKNOWN",
      error: "timeout",
      countAttempt: false,
    });
  });

  it("retries FAILED executions with exponential backoff until maxAttempts", async () => {
    const retried = await runWith(job({ attempts: 1 }), outcome({ status: "FAILED", error: "reverted" }));
    expect(retried.queue.reschedule).toHaveBeenCalledWith("1", {
      phase: "EXECUTE",
      runAt: new Date(NOW + 2_000),
      lastStatus: "FAILED",
      error: "reverted",
      countAttempt: true,
    });

    const exhausted = await runWith(job({ attempts: 2 }), outcome({ status: "FAILED", error: "reverted" }));
    expect(exhausted.queue.fail).toHaveBeenCalledWith("1", "FAILED", "reverted");
  });

  it("reconciles when an execution already exists and executes when reconcile finds none", async () => {
    const duplicate = await runWith(job(), outcome({ status: "REJECTED", code: "DUPLICATE" }));
    expect(duplicate.queue.reschedule).toHaveBeenCalledWith("1", expect.objectContaining({ phase: "RECONCILE" }));

    const missing = await runWith(job({ phase: "RECONCILE" }), outcome({ status: "REJECTED", code: "NOT_FOUND" }));
    expect(missing.executor.reconcile).toHaveBeenCalledWith(OP);
    expect(missing.queue.reschedule).toHaveBeenCalledWith("1", expect.objectContaining({ phase: "EXECUTE" }));
  });

  it.each(["TOKEN_DISABLED", "CAPACITY_EXCEEDED", "TOKEN_NOT_ALLOWED"] as const)(
    "kills the job without re-sending when the policy rejects with %s",
    async (code) => {
      const { queue } = await runWith(job(), outcome({ status: "REJECTED", code, error: code }));
      expect(queue.fail).toHaveBeenCalledWith("1", "REJECTED", code);
      expect(queue.reschedule).not.toHaveBeenCalled();
    },
  );

  it("keeps retrying reconciliation on errors but gives up on execution errors at maxAttempts", async () => {
    const reconcileQueue = makeQueue([job({ phase: "RECONCILE", attempts: 9 })]);
    const failingReconcile = makeExecutor();
    failingReconcile.reconcile.mockRejectedValue(new Error("rpc down"));
    await new ExecutionWorker(reconcileQueue, failingReconcile, options).runOnce();
    expect(reconcileQueue.fail).not.toHaveBeenCalled();
    expect(reconcileQueue.reschedule).toHaveBeenCalledWith("1", expect.objectContaining({ phase: "RECONCILE" }));

    const executeQueue = makeQueue([job({ attempts: 2 })]);
    const failingExecute = makeExecutor();
    failingExecute.execute.mockRejectedValue(new Error("db down"));
    await new ExecutionWorker(executeQueue, failingExecute, options).runOnce();
    expect(executeQueue.fail).toHaveBeenCalledWith("1", "ERROR", "db down");
  });
});

describe("ExecutionWorker lifecycle", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("stops polling after stop() and waits for the job in progress", async () => {
    vi.useFakeTimers();
    const queue = makeQueue([job()]);
    let release: (value: ExecutionResult) => void = () => {};
    const executor = makeExecutor();
    executor.execute.mockReturnValue(new Promise<ExecutionResult>((resolve) => (release = resolve)));
    const worker = new ExecutionWorker(queue, executor, { ...options, pollIntervalMs: 1_000 });

    worker.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(executor.execute).toHaveBeenCalledTimes(1);

    const stopped = worker.stop();
    release(outcome({ status: "CONFIRMED" }));
    await stopped;
    expect(queue.complete).toHaveBeenCalledWith("1", "CONFIRMED");

    await vi.advanceTimersByTimeAsync(10_000);
    expect(queue.claim).toHaveBeenCalledTimes(1);
  });
});
