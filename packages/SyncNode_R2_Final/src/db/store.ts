import pg from "pg";
import { getAddress, type Address } from "viem";
import { normalizeOperationId } from "../operationId.js";
import { ExecutionPolicyError, validateExecution } from "../policy.js";
import type {
  ExecutionRequest,
  ExecutionScope,
  ExecutionState,
  Hex,
  OnChainPullCapacity,
  OperationStatus,
} from "../types.js";

const { Pool } = pg;

const OPERATION_STATUSES: readonly OperationStatus[] = ["RESERVED", "SUBMITTED", "CONFIRMED", "FAILED", "UNKNOWN"];

export interface ExecutionRow {
  operationId: Hex;
  owner: Address;
  token: Address;
  amount: bigint;
  status: OperationStatus;
  txHash: Hex | null;
  relayerNonce: number | null;
}

type Row = Record<string, unknown>;

function rowAddress(value: unknown): Address {
  return getAddress(String(value));
}

function rowStatus(value: unknown): OperationStatus {
  const status = OPERATION_STATUSES.find((s) => s === value);
  if (!status) throw new Error(`Corrupt execution status: ${String(value)}`);
  return status;
}

function rowTxHash(value: unknown): Hex | null {
  if (value === null || value === undefined) return null;
  const hash = String(value);
  if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) throw new Error(`Corrupt tx hash: ${hash}`);
  return `0x${hash.slice(2).toLowerCase()}`;
}

function rowToRequest(row: Row): ExecutionRequest {
  return {
    operationId: normalizeOperationId(String(row.operation_id)),
    owner: rowAddress(row.owner_address),
    token: rowAddress(row.token_address),
    amount: BigInt(String(row.amount)),
  };
}

function rowToExecution(row: Row): ExecutionRow {
  return {
    operationId: normalizeOperationId(String(row.operation_id)),
    owner: rowAddress(row.owner_address),
    token: rowAddress(row.token_address),
    amount: BigInt(String(row.amount)),
    status: rowStatus(row.status),
    txHash: rowTxHash(row.tx_hash),
    relayerNonce: row.relayer_nonce === null || row.relayer_nonce === undefined ? null : Number(row.relayer_nonce),
  };
}

function sameRequest(a: ExecutionRequest, b: ExecutionRequest): boolean {
  return (
    getAddress(a.owner) === getAddress(b.owner) && getAddress(a.token) === getAddress(b.token) && a.amount === b.amount
  );
}

export function normalizeSignature(value: string): Hex {
  if (!/^0x([0-9a-fA-F]{2})*$/.test(value)) throw new Error("Signature must be 0x-prefixed hex bytes");
  return `0x${value.slice(2).toLowerCase()}`;
}

export class PostgresExecutionStore {
  readonly pool: pg.Pool;

  constructor(
    connectionString: string,
    private readonly scope: ExecutionScope,
    options: { poolMax?: number } = {},
  ) {
    this.pool = new Pool({ connectionString, max: options.poolMax ?? 10 });
  }

  /**
   * Record a pull request. Resubmitting the same operationId with the same fields is a no-op;
   * different fields under an existing operationId are rejected.
   */
  async saveRequest(request: ExecutionRequest): Promise<ExecutionRequest> {
    const normalized: ExecutionRequest = {
      operationId: normalizeOperationId(request.operationId),
      owner: getAddress(request.owner),
      token: getAddress(request.token),
      amount: request.amount,
    };
    await this.pool.query(
      `INSERT INTO execution_requests (operation_id, owner_address, token_address, amount)
       VALUES ($1,$2,$3,$4) ON CONFLICT (operation_id) DO NOTHING`,
      [normalized.operationId, normalized.owner, normalized.token, normalized.amount.toString()],
    );
    const stored = await this.getRequest(normalized.operationId);
    if (!stored) throw new Error(`Request ${normalized.operationId} was not persisted`);
    if (!sameRequest(stored, normalized)) {
      throw new ExecutionPolicyError("operationId already used for a different request", "REQUEST_MISMATCH");
    }
    return stored;
  }

  async getRequest(operationId: string): Promise<ExecutionRequest | null> {
    const result = await this.pool.query("SELECT * FROM execution_requests WHERE operation_id=$1", [
      normalizeOperationId(operationId),
    ]);
    const row: Row | undefined = result.rows[0];
    return row ? rowToRequest(row) : null;
  }

  async getExecution(operationId: string): Promise<ExecutionRow | null> {
    const result = await this.pool.query("SELECT * FROM executions WHERE operation_id=$1", [
      normalizeOperationId(operationId),
    ]);
    const row: Row | undefined = result.rows[0];
    return row ? rowToExecution(row) : null;
  }

  private async getState(client: pg.PoolClient, request: ExecutionRequest): Promise<ExecutionState> {
    const result = await client.query(
      `SELECT operation_id, amount, status FROM executions WHERE owner_address=$1 AND token_address=$2`,
      [request.owner, request.token],
    );
    let inFlight = 0n;
    let operationStatus: OperationStatus | null = null;
    const rows: Row[] = result.rows;
    for (const row of rows) {
      const status = rowStatus(row.status);
      if (normalizeOperationId(String(row.operation_id)) === request.operationId) {
        operationStatus = status;
        continue;
      }
      if (status === "RESERVED" || status === "SUBMITTED" || status === "UNKNOWN") inFlight += BigInt(String(row.amount));
    }
    return { inFlight, operationStatus };
  }

  /**
   * Serialize reservations per (owner, token), validate against the on-chain capacity minus
   * in-flight pulls, and reserve. A FAILED execution (proven revert or rejected simulation, so
   * nothing is in flight) may be reserved again; anything else is a duplicate.
   */
  async reserveAtomically(operationId: string, capacity: OnChainPullCapacity): Promise<ExecutionRequest> {
    const id = normalizeOperationId(operationId);
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const requestResult = await client.query("SELECT * FROM execution_requests WHERE operation_id=$1", [id]);
      const requestRow: Row | undefined = requestResult.rows[0];
      if (!requestRow) throw new ExecutionPolicyError("Request not found", "NOT_FOUND");
      const request = rowToRequest(requestRow);

      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
        `${request.owner}:${request.token}`.toLowerCase(),
      ]);
      const state = await this.getState(client, request);
      validateExecution(request, state, capacity, this.scope);

      if (state.operationStatus === "FAILED") {
        await client.query(
          `UPDATE executions SET status='RESERVED', tx_hash=NULL, relayer_nonce=NULL, updated_at=now()
           WHERE operation_id=$1 AND status='FAILED'`,
          [id],
        );
      } else {
        await client.query(
          `INSERT INTO executions(operation_id, owner_address, token_address, amount, status)
           VALUES ($1,$2,$3,$4,'RESERVED')`,
          [id, request.owner, request.token, request.amount.toString()],
        );
      }
      await client.query("COMMIT");
      return request;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async markSubmitted(operationId: string, txHash: Hex, relayerNonce?: number): Promise<void> {
    await this.pool.query(
      `UPDATE executions SET status='SUBMITTED', tx_hash=$2, relayer_nonce=COALESCE($3, relayer_nonce), updated_at=now()
       WHERE operation_id=$1`,
      [operationId, txHash, relayerNonce ?? null],
    );
  }

  async markConfirmed(operationId: string): Promise<void> {
    await this.pool.query(`UPDATE executions SET status='CONFIRMED', updated_at=now() WHERE operation_id=$1`, [
      operationId,
    ]);
  }

  async markFailed(operationId: string): Promise<void> {
    await this.pool.query(`UPDATE executions SET status='FAILED', updated_at=now() WHERE operation_id=$1`, [
      operationId,
    ]);
  }

  async markUnknown(operationId: string, meta?: { txHash?: Hex; relayerNonce?: number }): Promise<void> {
    await this.pool.query(
      `UPDATE executions
       SET status='UNKNOWN',
           tx_hash=COALESCE($2, tx_hash),
           relayer_nonce=COALESCE($3, relayer_nonce),
           updated_at=now()
       WHERE operation_id=$1`,
      [operationId, meta?.txHash ?? null, meta?.relayerNonce ?? null],
    );
  }
}
