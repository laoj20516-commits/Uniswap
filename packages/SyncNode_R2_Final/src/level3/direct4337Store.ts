import type pg from 'pg'
import type { Address, Hex } from 'viem'
import { applySchema } from '../db/migrate.js'
import type { SignableUserOperation } from '../sponsored/userOperation.js'
import {
  operationFingerprint,
  type Direct4337Record,
  type Direct4337State,
  type Direct4337Store,
} from './direct4337.js'
import {
  assertDirect4337Plan,
  type Direct4337ExpiryProof,
  type Direct4337Plan,
} from './direct4337Plan.js'
import { assertDirect4337Plan as assertLegacyPlan } from './direct4337PlanLegacy.js'

function encode(record: Direct4337Record): string {
  return JSON.stringify(record, (_key, value: unknown) =>
    typeof value === 'bigint' ? { $uint: value.toString() } : value,
  )
}

function decode(value: unknown): Direct4337Record {
  if (typeof value !== 'string') throw new Error('CORRUPT_RECORD')
  // Trusted database boundary; canonical integrity is independently rebuilt before every use.
  const record: Direct4337Record = JSON.parse(value, (_key, field: unknown) => {
    if (
      typeof field === 'object' &&
      field !== null &&
      '$uint' in field &&
      typeof field.$uint === 'string' &&
      /^\d+$/.test(field.$uint)
    )
      return BigInt(field.$uint)
    return field
  })
  // Legacy records are read only for conservative expiry/reconciliation, never new sponsorship.
  if (record.plan.tokenCodeHash === undefined) assertLegacyPlan(record.plan)
  else assertDirect4337Plan(record.plan)
  if (String(record.state) === 'VERIFICATION_FAILED') record.state = 'PENDING_VERIFICATION'
  return record
}

export interface Direct4337BudgetLimits {
  /** Level 3's own UTC-day cap. */
  level3DailyWei: bigint
  /** The shared paymaster's GLOBAL cap (`SPONSOR_BUDGET_GLOBAL_DAILY_WEI`), also enforced by Level 2. */
  sharedGlobalDailyWei: bigint
}

const TERMINAL_STATES: readonly Direct4337State[] = ['CONFIRMED', 'REVERTED', 'EXPIRED']

export function isDirect4337Terminal(state: Direct4337State): boolean {
  return TERMINAL_STATES.includes(state)
}

/** Separate tables preserve V2 ledger semantics. Budget is retained for all issued sponsor signatures,
 * including UNKNOWN and reverted operations. Conservative accounting never refunds an ambiguous charge.
 * Every reservation also counts against the shared GLOBAL counter, so Level 2 and Level 3 together
 * never exceed the one paymaster deposit's daily cap.
 * Expired, never-included reservations can release their nonce only with finalized chain proof. */
export class PostgresDirect4337Store implements Direct4337Store {
  constructor(private readonly pool: pg.Pool, private readonly budget: Direct4337BudgetLimits) {
    if (budget.level3DailyWei <= 0n || budget.sharedGlobalDailyWei <= 0n)
      throw new Error('SPONSOR_BUDGET_REQUIRED')
  }

  /** Applies the full SyncNode schema; the Level 3 tables live in `schema.sql` with the shared counters. */
  async migrate(): Promise<void> {
    await applySchema(this.pool, { reset: false })
  }

  /** The most recently issued plan for this account, or null. Rows without an indexed account are never returned. */
  async latestForAccount(chainId: number, account: Address): Promise<Direct4337Record | null> {
    const result = await this.pool.query<{ record: unknown }>(
      'SELECT record FROM level3_direct_plans WHERE chain_id=$1 AND execution_account=$2 ORDER BY issued_at DESC, plan_id DESC LIMIT 1',
      [String(chainId), account.toLowerCase()],
    )
    const row = result.rows[0]
    return row === undefined ? null : decode(row.record)
  }

  private async transaction<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect()
    try {
      await client.query('BEGIN')
      const value = await work(client)
      await client.query('COMMIT')
      return value
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
  }

  async issue(plan: Direct4337Plan): Promise<Direct4337Record> {
    assertDirect4337Plan(plan)
    const record: Direct4337Record = {
      plan: structuredClone(plan),
      state: 'ISSUED',
    }
    await this.pool.query(
      'INSERT INTO level3_direct_plans(plan_id,plan_hash,state,record,chain_id,execution_account) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(plan_id) DO NOTHING',
      [
        plan.planId,
        plan.planHash,
        record.state,
        encode(record),
        String(plan.chainId),
        plan.executionAccount.toLowerCase(),
      ],
    )
    const stored = await this.get(plan.planId)
    if (stored.plan.planHash !== plan.planHash) throw new Error('IDEMPOTENCY_CONFLICT')
    return stored
  }

  async get(planId: string): Promise<Direct4337Record> {
    const result = await this.pool.query<{ record: unknown }>(
      'SELECT record FROM level3_direct_plans WHERE plan_id=$1',
      [planId],
    )
    const row = result.rows[0]
    if (row === undefined) throw new Error('PLAN_NOT_FOUND')
    return decode(row.record)
  }

  async reserve(
    planId: string,
    planHash: Hex,
    operation: SignableUserOperation,
    cost: bigint,
    validUntil?: bigint,
  ): Promise<Direct4337Record> {
    if (cost <= 0n) throw new Error('INVALID_RESERVATION_COST')
    operationFingerprint(operation)
    return this.transaction(async (client) => {
      const result = await client.query<{ record: unknown }>(
        'SELECT record FROM level3_direct_plans WHERE plan_id=$1 FOR UPDATE',
        [planId],
      )
      const record = decode(result.rows[0]?.record)
      const expiry = validUntil ?? record.plan.expiresAt
      if (expiry <= record.plan.createdAt || expiry > record.plan.expiresAt)
        throw new Error('INVALID_SPONSOR_EXPIRY')
      if (record.plan.planHash !== planHash || record.state !== 'ISSUED')
        throw new Error('RESERVATION_CONFLICT')
      if (
        operation.nonce !== record.plan.nonce ||
        operation.callData !== record.plan.callData ||
        operation.sender.toLowerCase() !== record.plan.executionAccount.toLowerCase()
      )
        throw new Error('RESERVATION_OPERATION_MISMATCH')
      // Use database time for budget windows, not a caller-controlled plan creation timestamp.
      const day = await client.query<{ day: string }>(
        "SELECT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC','YYYY-MM-DD') AS day",
      )
      const key = day.rows[0]?.day
      if (key === undefined) throw new Error('BUDGET_CLOCK_UNAVAILABLE')
      await client.query(
        'INSERT INTO level3_direct_budget(day,reserved) VALUES($1,0) ON CONFLICT(day) DO NOTHING',
        [key],
      )
      const budget = await client.query<{ reserved: string }>(
        'SELECT reserved FROM level3_direct_budget WHERE day=$1 FOR UPDATE',
        [key],
      )
      if (
        BigInt(budget.rows[0]?.reserved ?? this.budget.level3DailyWei.toString()) + cost >
        this.budget.level3DailyWei
      )
        throw new Error('BUDGET_EXCEEDED')
      // Same window rule as Level 2's budgetWindowStart (UTC day, epoch seconds), on the database clock.
      const window = await client.query<{ window_start: string }>(
        'SELECT (floor(extract(epoch FROM CURRENT_TIMESTAMP) / 86400) * 86400)::bigint AS window_start',
      )
      const windowStart = window.rows[0]?.window_start
      if (windowStart === undefined) throw new Error('BUDGET_CLOCK_UNAVAILABLE')
      await client.query(
        "INSERT INTO sponsor_budget_counters (scope, scope_key, window_start) VALUES ('GLOBAL','*',$1) ON CONFLICT DO NOTHING",
        [windowStart],
      )
      const shared = await client.query(
        `UPDATE sponsor_budget_counters SET reserved_wei = reserved_wei + $2::numeric
         WHERE scope='GLOBAL' AND scope_key='*' AND window_start=$1
           AND reserved_wei + spent_wei + $2::numeric <= $3::numeric
         RETURNING scope`,
        [windowStart, cost.toString(), this.budget.sharedGlobalDailyWei.toString()],
      )
      if (shared.rowCount !== 1) throw new Error('SHARED_BUDGET_EXCEEDED')
      await client.query(
        'INSERT INTO level3_direct_nonces(chain_id,account,nonce,plan_id) VALUES($1,$2,$3,$4)',
        [
          String(record.plan.chainId),
          record.plan.executionAccount.toLowerCase(),
          record.plan.nonce.toString(),
          planId,
        ],
      )
      await client.query('UPDATE level3_direct_budget SET reserved=reserved+$2 WHERE day=$1', [
        key,
        cost.toString(),
      ])
      const reserved: Direct4337Record = {
        ...record,
        state: 'RESERVED',
        operation,
        validUntil: expiry,
      }
      await client.query('UPDATE level3_direct_plans SET state=$2,record=$3 WHERE plan_id=$1', [
        planId,
        reserved.state,
        encode(reserved),
      ])
      return reserved
    })
  }

  /** The caller obtains this proof from the trusted independent chain adapter, never HTTP JSON.
   * Row lock serializes expiry with signing/state changes; budget is deliberately untouched. */
  async expire(planId: string, proof: Direct4337ExpiryProof): Promise<Direct4337Record> {
    return this.transaction(async (client) => {
      const result = await client.query<{ record: unknown }>(
        'SELECT record FROM level3_direct_plans WHERE plan_id=$1 FOR UPDATE',
        [planId],
      )
      const record = decode(result.rows[0]?.record)
      if (['EXPIRED', 'CONFIRMED', 'REVERTED'].includes(record.state)) return record
      const p = record.plan
      if (
        proof.chainId !== p.chainId ||
        proof.account.toLowerCase() !== p.executionAccount.toLowerCase() ||
        proof.entryPoint.toLowerCase() !== p.binding.entryPoint.toLowerCase() ||
        !/^0x[0-9a-fA-F]{64}$/.test(proof.blockHash) ||
        /^0x0{64}$/.test(proof.blockHash)
      )
        throw new Error('INVALID_EXPIRY_PROOF')
      const validUntil = record.validUntil ?? p.expiresAt
      if (proof.timestamp <= validUntil || proof.nonce !== p.nonce) return record
      const expired: Direct4337Record = { ...record, state: 'EXPIRED' }
      await client.query('UPDATE level3_direct_plans SET state=$2,record=$3 WHERE plan_id=$1', [
        planId,
        expired.state,
        encode(expired),
      ])
      await client.query(
        'DELETE FROM level3_direct_nonces WHERE plan_id=$1 AND chain_id=$2 AND account=$3 AND nonce=$4',
        [planId, String(p.chainId), p.executionAccount.toLowerCase(), p.nonce.toString()],
      )
      return expired
    })
  }

  async cas(
    planId: string,
    from: readonly Direct4337State[],
    patch: Partial<Omit<Direct4337Record, 'plan'>>,
  ): Promise<Direct4337Record> {
    return this.transaction(async (client) => {
      const result = await client.query<{ record: unknown }>(
        'SELECT record FROM level3_direct_plans WHERE plan_id=$1 FOR UPDATE',
        [planId],
      )
      const record = decode(result.rows[0]?.record)
      if (!from.includes(record.state) || patch.state === undefined)
        throw new Error('STATE_CONFLICT')
      const allowed: Record<Direct4337State, readonly Direct4337State[]> = {
        ISSUED: [],
        RESERVED: ['SPONSORED'],
        SPONSORED: ['SIGNED', 'REJECTED'],
        REJECTED: ['REJECTED', 'SIGNED'],
        EXPIRED: [],
        SIGNED: ['SUBMITTING'],
        SUBMITTING: ['SUBMITTING', 'UNKNOWN', 'CONFIRMED', 'REVERTED', 'PENDING_VERIFICATION'],
        UNKNOWN: ['SUBMITTING', 'CONFIRMED', 'REVERTED', 'PENDING_VERIFICATION'],
        CONFIRMED: [],
        REVERTED: [],
        PENDING_VERIFICATION: ['PENDING_VERIFICATION', 'CONFIRMED', 'REVERTED'],
      }
      if (!allowed[record.state].includes(patch.state)) throw new Error('ILLEGAL_TRANSITION')
      for (const field of [
        'validUntil',
        'operation',
        'signature',
        'paymasterData',
        'userOpHash',
        'txHash',
      ] as const) {
        if (
          record[field] !== undefined &&
          patch[field] !== undefined &&
          JSON.stringify(record[field], (_key, value: unknown) =>
            typeof value === 'bigint' ? value.toString() : value,
          ) !==
            JSON.stringify(patch[field], (_key, value: unknown) =>
              typeof value === 'bigint' ? value.toString() : value,
            )
        )
          throw new Error('IMMUTABLE_AUTHORIZATION')
      }
      const next = { ...record, ...patch }
      if (next.state === 'SPONSORED' && (!next.paymasterData || !next.userOpHash))
        throw new Error('SPONSORSHIP_MISSING')
      if (next.state === 'SIGNED' && !next.signature) throw new Error('SIGNATURE_MISSING')
      await client.query('UPDATE level3_direct_plans SET state=$2,record=$3 WHERE plan_id=$1', [
        planId,
        next.state,
        encode(next),
      ])
      return next
    })
  }
}
