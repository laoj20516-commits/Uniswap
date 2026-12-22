import pg from 'pg'
import type { Hex } from 'viem'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { AMBIRE_ACCOUNT_7702_SEPOLIA } from '../src/level3/eoa7702/ambireAccount7702.js'
import {
  EOA7702_LOG_RANGE_LIMIT,
  createEoa7702Reconciler,
  eoa7702LogSearchRanges,
  type Eoa7702ReconcileReads,
} from '../src/level3/eoa7702/eoa7702Reconciler.js'
import type { Eoa7702Snapshot } from '../src/level3/eoa7702/eoa7702Reconcile.js'
import { PostgresEoa7702Store } from '../src/level3/eoa7702/eoa7702Store.js'
import { startLocalPostgres, type LocalPostgres } from '../scripts/pglite.js'
import { CREATED_AT, SEPOLIA, eoa7702Operation, eoa7702Plan } from './eoa7702Fixtures.js'

const TX: Hex = `0x${'7a'.repeat(32)}`
const HASH: Hex = `0x${'ab'.repeat(32)}`
let postgres: LocalPostgres
let pool: pg.Pool
let store: PostgresEoa7702Store
let world: { event: boolean; finalized: bigint; logs: Record<string, unknown>[] }

beforeAll(async () => {
  postgres = await startLocalPostgres()
  pool = new pg.Pool({ connectionString: postgres.databaseUrl, max: 1 })
  store = new PostgresEoa7702Store(pool, { dailyWei: 10n ** 16n, sharedGlobalDailyWei: 10n ** 17n })
  await store.migrate()
}, 60_000)
afterAll(async () => {
  await pool?.end()
  await postgres?.close()
})
beforeEach(async () => {
  await pool.query('TRUNCATE level3_eoa7702_plans, level3_eoa7702_budget, level3_direct_nonces, sponsor_budget_counters')
  world = { event: false, finalized: CREATED_AT, logs: [] }
})

async function sponsored() {
  const plan = eoa7702Plan()
  await store.issue(plan, `0x${'0f'.repeat(32)}`, `0x${'5e'.repeat(32)}`)
  await store.reserve({
    planId: plan.planId,
    planHash: plan.planHash,
    operation: eoa7702Operation(plan),
    cost: 10n ** 15n,
    validUntil: CREATED_AT + 600n,
    delegation: 'UNDELEGATED',
    authorization: { address: AMBIRE_ACCOUNT_7702_SEPOLIA, chainId: SEPOLIA, nonce: 0, r: `0x${'11'.repeat(32)}`, s: `0x${'22'.repeat(32)}`, yParity: 0 },
  })
  await store.cas(plan.planId, ['RESERVED'], { state: 'SPONSORED', paymasterData: '0x1234', userOpHash: HASH })
  return plan.planId
}

const SNAPSHOT: Eoa7702Snapshot = {
  blockHash: `0x${'b1'.repeat(32)}`,
  delegation: { code: undefined, implementationCode: undefined, eoaNonce: 0, entryPointNonce: 0n },
  business: {
    erc20Allowance: 0n,
    permit2Amount: 0n,
    permit2Expiration: 0n,
    permit2Nonce: 0n,
    activated: false,
    paused: false,
    revoked: false,
    policyHash: HASH,
    policyOwner: eoa7702Plan().owner,
    spentLifetime: 0n,
  },
}

function reads(overrides: Partial<Eoa7702ReconcileReads> = {}): Eoa7702ReconcileReads {
  return {
    expiryProof: async ({ owner, entryPoint, chainId }) => ({ chainId, account: owner, entryPoint, blockHash: `0x${'f1'.repeat(32)}`, timestamp: world.finalized, nonce: 0n }),
    findUserOperationEvent: async () => (world.event ? { txHash: TX, blockNumber: 100n } : null),
    bundle: async () => ({ blockHash: `0x${'b1'.repeat(32)}`, blockNumber: 100n, status: 'success', confirmations: 3n, transaction: { to: null, input: '0x', type: 'eip7702' }, logs: [] }),
    snapshotAt: async () => SNAPSHOT,
    ...overrides,
  }
}

function reconciler(verify?: () => Promise<'CONFIRMED' | 'REVERTED'>, readOverrides: Partial<Eoa7702ReconcileReads> = {}) {
  return createEoa7702Reconciler({
    store,
    reads: reads(readOverrides),
    confirmations: 2n,
    log: (event) => world.logs.push(event),
    ...(verify === undefined ? {} : { verify }),
  })
}

describe('createEoa7702Reconciler', () => {
  it('keeps a sponsored plan without an event until a finalized proof passes validUntil', async () => {
    const planId = await sponsored()
    expect((await reconciler()(planId)).state).toBe('SPONSORED')
    world.finalized = CREATED_AT + 700n
    expect((await reconciler()(planId)).state).toBe('EXPIRED')
  })

  it('confirms only through the receipt check and records the transaction', async () => {
    const planId = await sponsored()
    world.event = true
    const record = await reconciler(async () => 'CONFIRMED')(planId)
    expect(record.state).toBe('CONFIRMED')
    expect(record.txHash).toBe(TX)
  })

  it('keeps a found operation pending verification when the check fails, with a bounded code', async () => {
    const planId = await sponsored()
    world.event = true
    const record = await reconciler(async () => {
      throw new Error('BUSINESS_READBACK_MISMATCH')
    })(planId)
    expect(record.state).toBe('PENDING_VERIFICATION')
    expect(record.verificationErrorCode).toBe('BUSINESS_READBACK_MISMATCH')
    const later = await reconciler(async () => 'REVERTED')(planId)
    expect(later.state).toBe('REVERTED')
  })

  it('should drop the pending verification code when a later check confirms the plan', async () => {
    const planId = await sponsored()
    world.event = true
    await reconciler(async () => {
      throw new Error('FOREIGN_OWNER_AUTHORIZATION')
    })(planId)
    expect((await store.get(planId)).verificationErrorCode).toBe('FOREIGN_OWNER_AUTHORIZATION')

    await reconciler(async () => 'CONFIRMED')(planId)

    const stored = await store.get(planId)
    expect(stored.state).toBe('CONFIRMED')
    expect(stored.txHash).toBe(TX)
    expect(stored.verificationErrorCode).toBeUndefined()
  })

  it('leaves the state unchanged when the evidence cannot be read', async () => {
    const planId = await sponsored()
    world.event = true
    const failing = reconciler(async () => 'CONFIRMED', {
      bundle: async () => {
        throw new Error('rpc down')
      },
    })
    await expect(failing(planId)).rejects.toThrow()
    expect((await store.get(planId)).state).toBe('SPONSORED')
  })

  it('expires an issued plan only on a finalized proof past its expiry', async () => {
    const plan = eoa7702Plan()
    await store.issue(plan, `0x${'0f'.repeat(32)}`, `0x${'5e'.repeat(32)}`)
    expect((await reconciler()(plan.planId)).state).toBe('ISSUED')
    world.finalized = CREATED_AT + 901n
    expect((await reconciler()(plan.planId)).state).toBe('EXPIRED')
  })
})

describe('eoa7702LogSearchRanges', () => {
  it('should split a 20,000-block lookback into contiguous ranges within the provider limit', () => {
    const ranges = eoa7702LogSearchRanges(11_962_812n, 20_000n)
    expect(ranges).toEqual([
      { fromBlock: 11_952_812n, toBlock: 11_962_812n },
      { fromBlock: 11_942_812n, toBlock: 11_952_811n },
    ])
    for (const range of ranges) expect(range.toBlock - range.fromBlock).toBeLessThanOrEqual(EOA7702_LOG_RANGE_LIMIT)
  })

  it('should stop at block 0 for a chain younger than the lookback', () => {
    expect(eoa7702LogSearchRanges(500n, 20_000n)).toEqual([{ fromBlock: 0n, toBlock: 500n }])
  })

  it('should refuse a non-positive span', () => {
    expect(() => eoa7702LogSearchRanges(10n, 5n, 0n)).toThrow('LOG_RANGE_INVALID')
  })
})
