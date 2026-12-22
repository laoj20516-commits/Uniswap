import type pg from "pg";
import { normalizeOperationId } from "../operationId.js";
import type { Hex } from "../types.js";

export type JobPhase = "EXECUTE" | "RECONCILE";
export type JobState = "QUEUED" | "RUNNING" | "DONE" | "DEAD";

export interface ExecutionJob {
  jobId: string;
  operationId: Hex;
  phase: JobPhase;
  attempts: number;
}

export interface JobRecord extends ExecutionJob {
  state: JobState;
  runAfter: Date;
  lastStatus: string | null;
  lastError: string | null;
}

export interface RescheduleJob {
  phase: JobPhase;
  runAt: Date;
  lastStatus: string;
  error?: string;
  /** Counts toward `maxAttempts` (failed execute attempts only). */
  countAttempt: boolean;
}

export interface JobQueue {
  /** Lease due jobs. Jobs whose lease expired (worker crashed mid-run) come back as RECONCILE. */
  claim(limit: number, leaseMs: number): Promise<ExecutionJob[]>;
  complete(jobId: string, lastStatus: string): Promise<void>;
  reschedule(jobId: string, next: RescheduleJob): Promise<void>;
  fail(jobId: string, lastStatus: string, error: string): Promise<void>;
}

const PHASES: readonly JobPhase[] = ["EXECUTE", "RECONCILE"];
const STATES: readonly JobState[] = ["QUEUED", "RUNNING", "DONE", "DEAD"];

type Row = Record<string, unknown>;

function rowPhase(value: unknown): JobPhase {
  const phase = PHASES.find((p) => p === value);
  if (!phase) throw new Error(`Corrupt job phase: ${String(value)}`);
  return phase;
}

function rowState(value: unknown): JobState {
  const state = STATES.find((s) => s === value);
  if (!state) throw new Error(`Corrupt job state: ${String(value)}`);
  return state;
}

function rowToJob(row: Row): ExecutionJob {
  return {
    jobId: String(row.job_id),
    operationId: normalizeOperationId(String(row.operation_id)),
    phase: rowPhase(row.phase),
    attempts: Number(row.attempts),
  };
}

function rowToRecord(row: Row): JobRecord {
  return {
    ...rowToJob(row),
    state: rowState(row.state),
    runAfter: new Date(String(row.run_after)),
    lastStatus: row.last_status === null || row.last_status === undefined ? null : String(row.last_status),
    lastError: row.last_error === null || row.last_error === undefined ? null : String(row.last_error),
  };
}

export class PostgresJobQueue implements JobQueue {
  constructor(private readonly pool: pg.Pool) {}

  /** Idempotent per operation: an existing job is returned unchanged. */
  async enqueue(operationId: string, runAfter?: Date): Promise<JobRecord> {
    const id = normalizeOperationId(operationId);
    await this.pool.query(
      `INSERT INTO execution_jobs (operation_id, state, phase, run_after)
       VALUES ($1, 'QUEUED', 'EXECUTE', COALESCE($2, now()))
       ON CONFLICT (operation_id) DO NOTHING`,
      [id, runAfter ?? null],
    );
    const record = await this.get(id);
    if (!record) throw new Error(`Job for ${id} was not persisted`);
    return record;
  }

  async get(operationId: string): Promise<JobRecord | null> {
    const result = await this.pool.query("SELECT * FROM execution_jobs WHERE operation_id=$1", [
      normalizeOperationId(operationId),
    ]);
    const row: Row | undefined = result.rows[0];
    return row ? rowToRecord(row) : null;
  }

  async claim(limit: number, leaseMs: number): Promise<ExecutionJob[]> {
    const result = await this.pool.query(
      `WITH due AS (
         SELECT job_id FROM execution_jobs
         WHERE (state = 'QUEUED' AND run_after <= now())
            OR (state = 'RUNNING' AND locked_until < now())
         ORDER BY run_after
         FOR UPDATE SKIP LOCKED
         LIMIT $1
       )
       UPDATE execution_jobs j
          SET phase = CASE WHEN j.state = 'RUNNING' THEN 'RECONCILE' ELSE j.phase END,
              state = 'RUNNING',
              locked_until = now() + ($2::bigint * interval '1 millisecond'),
              updated_at = now()
         FROM due
        WHERE j.job_id = due.job_id
       RETURNING j.*`,
      [limit, leaseMs],
    );
    const rows: Row[] = result.rows;
    return rows.map(rowToJob);
  }

  async complete(jobId: string, lastStatus: string): Promise<void> {
    await this.pool.query(
      `UPDATE execution_jobs SET state='DONE', locked_until=NULL, last_status=$2, last_error=NULL, updated_at=now()
       WHERE job_id=$1`,
      [jobId, lastStatus],
    );
  }

  async reschedule(jobId: string, next: RescheduleJob): Promise<void> {
    await this.pool.query(
      `UPDATE execution_jobs
          SET state='QUEUED', phase=$2, run_after=$3, locked_until=NULL, last_status=$4, last_error=$5,
              attempts = attempts + CASE WHEN $6 THEN 1 ELSE 0 END, updated_at=now()
        WHERE job_id=$1`,
      [jobId, next.phase, next.runAt, next.lastStatus, next.error ?? null, next.countAttempt],
    );
  }

  async fail(jobId: string, lastStatus: string, error: string): Promise<void> {
    await this.pool.query(
      `UPDATE execution_jobs SET state='DEAD', locked_until=NULL, last_status=$2, last_error=$3, updated_at=now()
       WHERE job_id=$1`,
      [jobId, lastStatus, error],
    );
  }
}
