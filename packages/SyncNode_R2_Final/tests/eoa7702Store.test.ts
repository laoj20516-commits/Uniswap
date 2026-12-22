import pg from 'pg'
import { getAddress, type Hex } from 'viem'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { AMBIRE_ACCOUNT_7702_SEPOLIA } from '../src/level3/eoa7702/ambireAccount7702.js'
import type { Eoa7702Authorization } from '../src/level3/eoa7702/authorization.js'
import { PostgresEoa7702Store, type Eoa7702Reservation } from '../src/level3/eoa7702/eoa7702Store.js'
import { ENTRY_POINT_V07 } from '../src/sponsored/plan.js'
import { startLocalPostgres, type LocalPostgres } from '../scripts/pglite.js'
import { CREATED_AT, OWNER, SEPOLIA, eoa7702Operation, eoa7702Plan } from './eoa7702Fixtures.js'

let postgres: LocalPostgres
let pool: pg.Pool
let store: PostgresEoa7702Store
const DAILY = 10n ** 16n
const GLOBAL = 2n * 10n ** 16n
const HASH: Hex = `0x${'ab'.repeat(32)}`
const TOKEN_HASH: Hex = `0x${'0f'.repeat(32)}`
const SESSION: Hex = `0x${'5e'.repeat(32)}`
const AUTH: Eoa7702Authorization = {
  address: AMBIRE_ACCOUNT_7702_SEPOLIA,
  chainId: SEPOLIA,
  nonce: 0,
  r: `0x${'11'.repeat(32)}`,
  s: `0x${'22'.repeat(32)}`,
  yParity: 1,
}

beforeAll(async () => {
  postgres = await startLocalPostgres()
  pool = new pg.Pool({ connectionString: postgres.databaseUrl, max: 1 })
  store = new PostgresEoa7702Store(pool, { dailyWei: DAILY, sharedGlobalDailyWei: GLOBAL })
  await store.migrate()
}, 60_000)
afterAll(async () => {
  await pool?.end()
  await postgres?.close()
})
beforeEach(async () => {
  await pool.query('TRUNCATE level3_eoa7702_plans, level3_eoa7702_budget, level3_direct_nonces, sponsor_budget_counters, level3_eoa7702_pvg_exceptions')
})

function reservation(overrides: Partial<Eoa7702Reservation> = {}, planId = 'plan-eoa-1'): Eoa7702Reservation {
  const plan = eoa7702Plan({ planId })
  return {
    planId,
    planHash: plan.planHash,
    operation: eoa7702Operation(plan),
    cost: 10n ** 15n,
    validUntil: CREATED_AT + 600n,
    delegation: 'UNDELEGATED',
    authorization: AUTH,
    ...overrides,
  }
}

async function counters() {
  const own = await pool.query<{ reserved: string }>('SELECT reserved FROM level3_eoa7702_budget')
  const shared = await pool.query<{ reserved_wei: string }>("SELECT reserved_wei FROM sponsor_budget_counters WHERE scope='GLOBAL'")
  const nonces = await pool.query<{ plan_id: string }>('SELECT plan_id FROM level3_direct_nonces')
  return {
    own: own.rows[0]?.reserved ?? '0',
    shared: shared.rows[0]?.reserved_wei ?? '0',
    nonces: nonces.rows.map((row) => row.plan_id),
  }
}

describe('PostgresEoa7702Store', () => {
  it('refuses a daily budget above the shared GLOBAL cap', () => {
    expect(() => new PostgresEoa7702Store(pool, { dailyWei: GLOBAL + 1n, sharedGlobalDailyWei: GLOBAL })).toThrow(
      'BUDGET_EXCEEDS_SHARED_GLOBAL',
    )
  })

  it('refuses to issue a plan without a session token hash', async () => {
    await expect(store.issue(eoa7702Plan(), '0x1234', SESSION)).rejects.toThrow('PLAN_TOKEN_HASH_REQUIRED')
  })

  it('issues idempotently and finds the latest plan of the owner', async () => {
    const plan = eoa7702Plan()
    await store.issue(plan, TOKEN_HASH, SESSION)
    await store.issue(plan, TOKEN_HASH, SESSION)
    expect((await store.latestForOwner(SEPOLIA, OWNER))?.plan.planId).toBe('plan-eoa-1')
  })

  it('reserves both budgets and the nonce in one step, keeping the authorization', async () => {
    await store.issue(eoa7702Plan(), TOKEN_HASH, SESSION)
    const reserved = await store.reserve(reservation())
    expect(reserved.state).toBe('RESERVED')
    expect(reserved.delegationAtReserve).toBe('UNDELEGATED')
    expect(reserved.authorization).toEqual(AUTH)
    expect(await counters()).toEqual({ own: '1000000000000000', shared: '1000000000000000', nonces: ['plan-eoa-1'] })
  })

  it('refuses a second reservation of the same plan', async () => {
    await store.issue(eoa7702Plan(), TOKEN_HASH, SESSION)
    await store.reserve(reservation())
    await expect(store.reserve(reservation())).rejects.toThrow('RESERVATION_CONFLICT')
  })

  it('should claim the preVerificationGas exception only for a first upgrade', async () => {
    await store.issue(eoa7702Plan(), TOKEN_HASH, SESSION)
    await expect(store.reserve(reservation({ preVerificationGasException: true, delegation: 'AMBIRE_DELEGATED', authorization: null }))).rejects.toThrow(
      'PVG_EXCEPTION_FIRST_UPGRADE_ONLY',
    )
    const reserved = await store.reserve(reservation({ preVerificationGasException: true }))
    expect(reserved.preVerificationGasException).toBe(true)
    expect((await pool.query('SELECT plan_id FROM level3_eoa7702_pvg_exceptions')).rows).toEqual([{ plan_id: 'plan-eoa-1' }])
  })

  it('should refuse a second claim by the same owner and roll back its whole reservation', async () => {
    await store.issue(eoa7702Plan(), TOKEN_HASH, SESSION)
    await store.issue(eoa7702Plan({ planId: 'plan-eoa-2' }), TOKEN_HASH, SESSION)
    await store.reserve(reservation({ preVerificationGasException: true }))
    const plan2 = eoa7702Plan({ planId: 'plan-eoa-2' })
    await expect(
      store.reserve(reservation({ preVerificationGasException: true, operation: eoa7702Operation(plan2, { nonce: 1n }) }, 'plan-eoa-2')),
    ).rejects.toThrow('PVG_EXCEPTION_ALREADY_USED')
    expect((await store.get('plan-eoa-2')).state).toBe('ISSUED')
    expect(await counters()).toEqual({ own: '1000000000000000', shared: '1000000000000000', nonces: ['plan-eoa-1'] })
  })

  it('refuses a nonce another plan already holds for the same sender', async () => {
    await store.issue(eoa7702Plan(), TOKEN_HASH, SESSION)
    await store.issue(eoa7702Plan({ planId: 'plan-eoa-2' }), TOKEN_HASH, SESSION)
    await store.reserve(reservation())
    await expect(store.reserve(reservation({}, 'plan-eoa-2'))).rejects.toThrow()
    expect((await counters()).nonces).toEqual(['plan-eoa-1'])
    expect((await counters()).own).toBe('1000000000000000')
  })

  it('refuses an undelegated reservation without an authorization', async () => {
    await store.issue(eoa7702Plan(), TOKEN_HASH, SESSION)
    await expect(store.reserve(reservation({ authorization: null }))).rejects.toThrow('AUTHORIZATION_REQUIRED')
  })

  it('accepts an already delegated EOA without an authorization', async () => {
    await store.issue(eoa7702Plan(), TOKEN_HASH, SESSION)
    const reserved = await store.reserve(reservation({ delegation: 'AMBIRE_DELEGATED', authorization: null }))
    expect(reserved.authorization).toBeUndefined()
  })

  it.each<[string, Partial<Eoa7702Reservation>, string]>([
    ['another sender', { operation: eoa7702Operation(eoa7702Plan(), { sender: getAddress('0x2222222222222222222222222222222222222222') }) }, 'RESERVATION_OPERATION_MISMATCH'],
    ['other callData', { operation: eoa7702Operation(eoa7702Plan(), { callData: '0xabc5345e00' }) }, 'RESERVATION_OPERATION_MISMATCH'],
    ['an authorization for another implementation', { authorization: { ...AUTH, address: getAddress('0x63c0c19a282a1B52b07dD5a65b58948A07DAE32B') } }, 'RESERVATION_AUTHORIZATION_MISMATCH'],
    ['a validity past the plan', { validUntil: CREATED_AT + 901n }, 'INVALID_SPONSOR_EXPIRY'],
    ['another plan hash', { planHash: HASH }, 'RESERVATION_CONFLICT'],
  ])('refuses %s without charging any budget', async (_name, change, code) => {
    await store.issue(eoa7702Plan(), TOKEN_HASH, SESSION)
    await expect(store.reserve(reservation(change))).rejects.toThrow(code)
    expect(await counters()).toEqual({ own: '0', shared: '0', nonces: [] })
  })

  it('refuses a reservation above its own daily budget', async () => {
    await store.issue(eoa7702Plan(), TOKEN_HASH, SESSION)
    await expect(store.reserve(reservation({ cost: DAILY + 1n }))).rejects.toThrow('BUDGET_EXCEEDED')
    expect(await counters()).toEqual({ own: '0', shared: '0', nonces: [] })
  })

  it('refuses a reservation the shared GLOBAL counter cannot cover', async () => {
    await pool.query(
      "INSERT INTO sponsor_budget_counters (scope, scope_key, window_start, reserved_wei) VALUES ('GLOBAL','*',(floor(extract(epoch FROM CURRENT_TIMESTAMP) / 86400) * 86400)::bigint, $1)",
      [(GLOBAL - 10n).toString()],
    )
    await store.issue(eoa7702Plan(), TOKEN_HASH, SESSION)
    await expect(store.reserve(reservation())).rejects.toThrow('SHARED_BUDGET_EXCEEDED')
    expect((await counters()).own).toBe('0')
  })

  it('moves to SPONSORED only with paymaster data and keeps the signed fields immutable', async () => {
    await store.issue(eoa7702Plan(), TOKEN_HASH, SESSION)
    await store.reserve(reservation())
    await expect(store.cas('plan-eoa-1', ['RESERVED'], { state: 'SPONSORED' })).rejects.toThrow('SPONSORSHIP_MISSING')
    await expect(store.cas('plan-eoa-1', ['RESERVED'], { state: 'CONFIRMED' })).rejects.toThrow('ILLEGAL_TRANSITION')
    const sponsored = await store.cas('plan-eoa-1', ['RESERVED'], { state: 'SPONSORED', paymasterData: '0x1234', userOpHash: HASH })
    expect(sponsored.state).toBe('SPONSORED')
    await expect(
      store.cas('plan-eoa-1', ['SPONSORED'], { state: 'PENDING_VERIFICATION', userOpHash: `0x${'cd'.repeat(32)}` }),
    ).rejects.toThrow('IMMUTABLE_AUTHORIZATION')
  })
})

describe('PostgresEoa7702Store.expire', () => {
  const proof = (timestamp: bigint, nonce = 0n) => ({
    chainId: SEPOLIA,
    account: OWNER,
    entryPoint: ENTRY_POINT_V07,
    blockHash: HASH,
    timestamp,
    nonce,
  })

  it('expires an issued plan only after its own expiry', async () => {
    await store.issue(eoa7702Plan(), TOKEN_HASH, SESSION)
    expect((await store.expire('plan-eoa-1', proof(CREATED_AT + 900n))).state).toBe('ISSUED')
    expect((await store.expire('plan-eoa-1', proof(CREATED_AT + 901n))).state).toBe('EXPIRED')
  })

  it('keeps a sponsored reservation until validUntil has passed on a finalized block', async () => {
    await store.issue(eoa7702Plan(), TOKEN_HASH, SESSION)
    await store.reserve(reservation())
    expect((await store.expire('plan-eoa-1', proof(CREATED_AT + 600n))).state).toBe('RESERVED')
  })

  it('keeps the reservation when the nonce was used, even past validUntil', async () => {
    await store.issue(eoa7702Plan(), TOKEN_HASH, SESSION)
    await store.reserve(reservation())
    expect((await store.expire('plan-eoa-1', proof(CREATED_AT + 700n, 1n))).state).toBe('RESERVED')
    expect((await counters()).nonces).toEqual(['plan-eoa-1'])
  })

  it('releases the nonce but never the budget on a valid expiry proof', async () => {
    await store.issue(eoa7702Plan(), TOKEN_HASH, SESSION)
    await store.reserve(reservation())
    expect((await store.expire('plan-eoa-1', proof(CREATED_AT + 700n))).state).toBe('EXPIRED')
    expect(await counters()).toEqual({ own: '1000000000000000', shared: '1000000000000000', nonces: [] })
  })

  it('never expires an operation pending verification', async () => {
    await store.issue(eoa7702Plan(), TOKEN_HASH, SESSION)
    await store.reserve(reservation())
    await store.cas('plan-eoa-1', ['RESERVED'], { state: 'SPONSORED', paymasterData: '0x1234', userOpHash: HASH })
    await store.cas('plan-eoa-1', ['SPONSORED'], { state: 'PENDING_VERIFICATION', txHash: HASH })
    expect((await store.expire('plan-eoa-1', proof(CREATED_AT + 10_000n))).state).toBe('PENDING_VERIFICATION')
  })

  it('refuses a proof for another account', async () => {
    await store.issue(eoa7702Plan(), TOKEN_HASH, SESSION)
    await expect(
      store.expire('plan-eoa-1', { ...proof(CREATED_AT + 901n), account: getAddress('0x2222222222222222222222222222222222222222') }),
    ).rejects.toThrow('INVALID_EXPIRY_PROOF')
  })
})
