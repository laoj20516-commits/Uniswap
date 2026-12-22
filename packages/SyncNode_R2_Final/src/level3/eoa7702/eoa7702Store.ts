import type pg from 'pg'
import { isAddressEqual, type Address, type Hex } from 'viem'
import { applySchema } from '../../db/migrate.js'
import type { SignableUserOperation } from '../../sponsored/userOperation.js'
import { operationFingerprint } from '../direct4337.js'
import type { Eoa7702Authorization } from './authorization.js'
import { assertEoa7702Plan, type Eoa7702Plan } from './eoa7702Plan.js'

export type Eoa7702State =
  | 'ISSUED'
  | 'RESERVED'
  | 'SPONSORED'
  | 'PENDING_VERIFICATION'
  | 'CONFIRMED'
  | 'REVERTED'
  | 'EXPIRED'

export interface Eoa7702Record {
  plan: Eoa7702Plan
  state: Eoa7702State
  /** keccak256 of the token handed only to the session that created the plan; the gate requires it. */
  planTokenHash: Hex
  /** Keyed hash of the creating session; another session never receives this plan or its token. */
  sessionBinding: Hex
  /** The exact operation the sponsor signature covers (all gas and paymaster gas fields). */
  operation?: SignableUserOperation
  /** The EOA's delegation when the reservation was taken. */
  delegationAtReserve?: 'UNDELEGATED' | 'AMBIRE_DELEGATED'
  /** The 7702 tuple accepted with the reservation; required when the EOA was undelegated. */
  authorization?: Eoa7702Authorization
  /** The reservation claimed the owner's one first-upgrade preVerificationGas exception. */
  preVerificationGasException?: true
  validUntil?: bigint
  paymasterData?: Hex
  userOpHash?: Hex
  txHash?: Hex
  verificationErrorCode?: string
}

export interface Eoa7702ExpiryProof {
  chainId: number
  account: Address
  entryPoint: Address
  blockHash: Hex
  /** Timestamp of a finalized block. */
  timestamp: bigint
  /** `EntryPoint.getNonce(account, key)` at that block, for the reserved nonce's key. */
  nonce: bigint
}

export interface Eoa7702BudgetLimits {
  /** This path's own UTC-day cap. */
  dailyWei: bigint
  /** The shared paymaster's GLOBAL cap, also enforced by Level 2 and Direct4337. */
  sharedGlobalDailyWei: bigint
}

const TERMINAL: readonly Eoa7702State[] = ['CONFIRMED', 'REVERTED', 'EXPIRED']

export function isEoa7702Terminal(state: Eoa7702State): boolean {
  return TERMINAL.includes(state)
}

const ALLOWED: Record<Eoa7702State, readonly Eoa7702State[]> = {
  ISSUED: [],
  RESERVED: ['SPONSORED'],
  SPONSORED: ['PENDING_VERIFICATION', 'CONFIRMED', 'REVERTED'],
  PENDING_VERIFICATION: ['PENDING_VERIFICATION', 'CONFIRMED', 'REVERTED'],
  CONFIRMED: [],
  REVERTED: [],
  EXPIRED: [],
}

const IMMUTABLE = [
  'planTokenHash',
  'sessionBinding',
  'validUntil',
  'operation',
  'authorization',
  'preVerificationGasException',
  'paymasterData',
  'userOpHash',
  'txHash',
] as const

function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, field: unknown) => (typeof field === 'bigint' ? field.toString() : field))
}

function encode(record: Eoa7702Record): string {
  return JSON.stringify(record, (_key, value: unknown) =>
    typeof value === 'bigint' ? { $uint: value.toString() } : value,
  )
}

function decode(value: unknown): Eoa7702Record {
  if (typeof value !== 'string') throw new Error('CORRUPT_RECORD')
  // Trusted database boundary; the plan is rebuilt from its terms before any use.
  const record: Eoa7702Record = JSON.parse(value, (_key, field: unknown) => {
    if (typeof field === 'object' && field !== null && '$uint' in field && typeof field.$uint === 'string' && /^\d+$/.test(field.$uint))
      return BigInt(field.$uint)
    return field
  })
  assertEoa7702Plan(record.plan)
  return record
}

export interface Eoa7702Reservation {
  planId: string
  planHash: Hex
  operation: SignableUserOperation
  cost: bigint
  validUntil: bigint
  delegation: 'UNDELEGATED' | 'AMBIRE_DELEGATED'
  authorization: Eoa7702Authorization | null
  /** Claims the owner's one first-upgrade preVerificationGas exception in the same transaction. */
  preVerificationGasException?: boolean
}

/**
 * Durable state of EOA-path plans. Budget is kept for every issued sponsor signature, including
 * reverted and unknown outcomes; a reservation is never released except by a finalized expiry proof.
 */
export class PostgresEoa7702Store {
  constructor(private readonly pool: pg.Pool, private readonly budget: Eoa7702BudgetLimits) {
    if (budget.dailyWei <= 0n || budget.sharedGlobalDailyWei <= 0n) throw new Error('SPONSOR_BUDGET_REQUIRED')
    if (budget.dailyWei > budget.sharedGlobalDailyWei) throw new Error('BUDGET_EXCEEDS_SHARED_GLOBAL')
  }

  async migrate(): Promise<void> {
    await applySchema(this.pool, { reset: false })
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

  async issue(plan: Eoa7702Plan, planTokenHash: Hex, sessionBinding: Hex): Promise<Eoa7702Record> {
    assertEoa7702Plan(plan)
    if (!/^0x[0-9a-fA-F]{64}$/.test(planTokenHash)) throw new Error('PLAN_TOKEN_HASH_REQUIRED')
    if (!/^0x[0-9a-fA-F]{64}$/.test(sessionBinding)) throw new Error('SESSION_BINDING_REQUIRED')
    const record: Eoa7702Record = { plan: structuredClone(plan), state: 'ISSUED', planTokenHash, sessionBinding }
    await this.pool.query(
      'INSERT INTO level3_eoa7702_plans(plan_id,plan_hash,state,record,chain_id,owner) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(plan_id) DO NOTHING',
      [plan.planId, plan.planHash, record.state, encode(record), String(plan.chainId), plan.owner.toLowerCase()],
    )
    const stored = await this.get(plan.planId)
    if (stored.plan.planHash !== plan.planHash) throw new Error('IDEMPOTENCY_CONFLICT')
    return stored
  }

  async get(planId: string): Promise<Eoa7702Record> {
    const result = await this.pool.query<{ record: unknown }>('SELECT record FROM level3_eoa7702_plans WHERE plan_id=$1', [planId])
    const row = result.rows[0]
    if (row === undefined) throw new Error('PLAN_NOT_FOUND')
    return decode(row.record)
  }

  async latestForOwner(chainId: number, owner: Address): Promise<Eoa7702Record | null> {
    const result = await this.pool.query<{ record: unknown }>(
      'SELECT record FROM level3_eoa7702_plans WHERE chain_id=$1 AND owner=$2 ORDER BY issued_at DESC, plan_id DESC LIMIT 1',
      [String(chainId), owner.toLowerCase()],
    )
    const row = result.rows[0]
    return row === undefined ? null : decode(row.record)
  }

  /**
   * One transaction: plan row lock, the owner's preVerificationGas exception (when claimed), both
   * budgets and the (chain, sender, nonce) row, then RESERVED.
   */
  async reserve(r: Eoa7702Reservation): Promise<Eoa7702Record> {
    if (r.cost <= 0n) throw new Error('INVALID_RESERVATION_COST')
    const fingerprint = operationFingerprint(r.operation)
    if (r.delegation === 'UNDELEGATED' && r.authorization === null) throw new Error('AUTHORIZATION_REQUIRED')
    const exception = r.preVerificationGasException === true
    if (exception && (r.delegation !== 'UNDELEGATED' || r.authorization === null)) throw new Error('PVG_EXCEPTION_FIRST_UPGRADE_ONLY')
    return this.transaction(async (client) => {
      const result = await client.query<{ record: unknown }>('SELECT record FROM level3_eoa7702_plans WHERE plan_id=$1 FOR UPDATE', [r.planId])
      const record = decode(result.rows[0]?.record)
      const plan = record.plan
      if (plan.planHash !== r.planHash || record.state !== 'ISSUED') throw new Error('RESERVATION_CONFLICT')
      if (r.validUntil <= plan.createdAt || r.validUntil > plan.expiresAt) throw new Error('INVALID_SPONSOR_EXPIRY')
      if (
        !isAddressEqual(r.operation.sender, plan.owner) ||
        r.operation.callData.toLowerCase() !== plan.callData.toLowerCase() ||
        r.operation.deployment !== undefined
      )
        throw new Error('RESERVATION_OPERATION_MISMATCH')
      if (r.authorization !== null && !isAddressEqual(r.authorization.address, plan.binding.delegateImplementation))
        throw new Error('RESERVATION_AUTHORIZATION_MISMATCH')
      if (exception) {
        // The plan row is ISSUED under lock and a claim commits only with its reservation, so any
        // existing row belongs to another plan of this owner.
        const claimed = await client.query(
          `INSERT INTO level3_eoa7702_pvg_exceptions(chain_id,owner,plan_id,operation_fingerprint,pre_verification_gas)
           VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING plan_id`,
          [String(plan.chainId), plan.owner.toLowerCase(), r.planId, fingerprint, r.operation.preVerificationGas.toString()],
        )
        if (claimed.rowCount !== 1) throw new Error('PVG_EXCEPTION_ALREADY_USED')
      }
      const day = await client.query<{ day: string }>("SELECT to_char(CURRENT_TIMESTAMP AT TIME ZONE 'UTC','YYYY-MM-DD') AS day")
      const key = day.rows[0]?.day
      if (key === undefined) throw new Error('BUDGET_CLOCK_UNAVAILABLE')
      await client.query('INSERT INTO level3_eoa7702_budget(day,reserved) VALUES($1,0) ON CONFLICT(day) DO NOTHING', [key])
      const own = await client.query(
        'UPDATE level3_eoa7702_budget SET reserved = reserved + $2::numeric WHERE day=$1 AND reserved + $2::numeric <= $3::numeric RETURNING day',
        [key, r.cost.toString(), this.budget.dailyWei.toString()],
      )
      if (own.rowCount !== 1) throw new Error('BUDGET_EXCEEDED')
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
        [windowStart, r.cost.toString(), this.budget.sharedGlobalDailyWei.toString()],
      )
      if (shared.rowCount !== 1) throw new Error('SHARED_BUDGET_EXCEEDED')
      await client.query('INSERT INTO level3_direct_nonces(chain_id,account,nonce,plan_id) VALUES($1,$2,$3,$4)', [
        String(plan.chainId),
        plan.owner.toLowerCase(),
        r.operation.nonce.toString(),
        r.planId,
      ])
      const reserved: Eoa7702Record = {
        ...record,
        state: 'RESERVED',
        operation: r.operation,
        delegationAtReserve: r.delegation,
        ...(r.authorization === null ? {} : { authorization: r.authorization }),
        ...(exception ? { preVerificationGasException: true as const } : {}),
        validUntil: r.validUntil,
      }
      await client.query('UPDATE level3_eoa7702_plans SET state=$2,record=$3 WHERE plan_id=$1', [r.planId, reserved.state, encode(reserved)])
      return reserved
    })
  }

  async cas(planId: string, from: readonly Eoa7702State[], patch: Partial<Omit<Eoa7702Record, 'plan'>>): Promise<Eoa7702Record> {
    return this.transaction(async (client) => {
      const result = await client.query<{ record: unknown }>('SELECT record FROM level3_eoa7702_plans WHERE plan_id=$1 FOR UPDATE', [planId])
      const record = decode(result.rows[0]?.record)
      if (!from.includes(record.state) || patch.state === undefined) throw new Error('STATE_CONFLICT')
      if (!ALLOWED[record.state].includes(patch.state)) throw new Error('ILLEGAL_TRANSITION')
      for (const field of IMMUTABLE) {
        if (record[field] !== undefined && patch[field] !== undefined && canonical(record[field]) !== canonical(patch[field]))
          throw new Error('IMMUTABLE_AUTHORIZATION')
      }
      // A verification code describes only a PENDING_VERIFICATION record; it does not survive the move out.
      const { verificationErrorCode: _pending, ...settled } = record
      const next: Eoa7702Record = { ...(patch.state === 'PENDING_VERIFICATION' ? record : settled), ...patch }
      if (next.state === 'SPONSORED' && (!next.paymasterData || !next.userOpHash)) throw new Error('SPONSORSHIP_MISSING')
      await client.query('UPDATE level3_eoa7702_plans SET state=$2,record=$3 WHERE plan_id=$1', [planId, next.state, encode(next)])
      return next
    })
  }

  /**
   * Expires only on a finalized proof. An issued plan expires after its own expiry; a reserved or
   * sponsored one only when the proof is past `validUntil` and the reserved nonce is still unused.
   * Budget is never returned.
   */
  async expire(planId: string, proof: Eoa7702ExpiryProof): Promise<Eoa7702Record> {
    return this.transaction(async (client) => {
      const result = await client.query<{ record: unknown }>('SELECT record FROM level3_eoa7702_plans WHERE plan_id=$1 FOR UPDATE', [planId])
      const record = decode(result.rows[0]?.record)
      if (isEoa7702Terminal(record.state) || record.state === 'PENDING_VERIFICATION') return record
      const plan = record.plan
      if (
        proof.chainId !== plan.chainId ||
        !isAddressEqual(proof.account, plan.owner) ||
        !isAddressEqual(proof.entryPoint, plan.binding.entryPoint) ||
        !/^0x[0-9a-fA-F]{64}$/.test(proof.blockHash) ||
        /^0x0{64}$/.test(proof.blockHash)
      )
        throw new Error('INVALID_EXPIRY_PROOF')
      if (record.state === 'ISSUED') {
        if (proof.timestamp <= plan.expiresAt) return record
      } else {
        const operation = record.operation
        if (operation === undefined) throw new Error('RESERVED_OPERATION_MISSING')
        if (proof.timestamp <= (record.validUntil ?? plan.expiresAt) || proof.nonce !== operation.nonce) return record
        await client.query('DELETE FROM level3_direct_nonces WHERE plan_id=$1 AND chain_id=$2 AND account=$3 AND nonce=$4', [
          planId,
          String(plan.chainId),
          plan.owner.toLowerCase(),
          operation.nonce.toString(),
        ])
      }
      const expired: Eoa7702Record = { ...record, state: 'EXPIRED' }
      await client.query('UPDATE level3_eoa7702_plans SET state=$2,record=$3 WHERE plan_id=$1', [planId, expired.state, encode(expired)])
      return expired
    })
  }
}
