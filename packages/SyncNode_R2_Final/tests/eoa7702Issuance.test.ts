import pg from 'pg'
import { getAddress, keccak256, type Address, type Hex } from 'viem'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Eoa7702Config } from '../src/level3/eoa7702/eoa7702Config.js'
import {
  createEoa7702Issuer,
  eoa7702PlanToken,
  eoa7702PlanTokenHash,
  type Eoa7702IssuanceReads,
} from '../src/level3/eoa7702/eoa7702Issuance.js'
import { eoa7702SpenderSalt, type Eoa7702RegistryEntry } from '../src/level3/eoa7702/eoa7702Registry.js'
import { PostgresEoa7702Store } from '../src/level3/eoa7702/eoa7702Store.js'
import { hashLevel3PolicyStruct } from '../src/level3/policy.js'
import { startLocalPostgres, type LocalPostgres } from '../scripts/pglite.js'
import { CREATED_AT, OWNER, SEPOLIA, SPENDER, TOKEN, eoa7702Terms } from './eoa7702Fixtures.js'

const FACTORY = getAddress('0x320699C41b8e9a03579D2E51B2768549797a87F4')
const CODE = { factory: '0x60040404', token: '0x60060606', spender: '0x60070707' } as const
const SECRET = new Uint8Array(32).fill(7)
const SESSION = 'session-aaaaaaaaaaaaaaaa'
const OTHER_SESSION = 'session-bbbbbbbbbbbbbbbb'
const policy = eoa7702Terms().policy
const entry: Eoa7702RegistryEntry = {
  chainId: SEPOLIA,
  owner: OWNER,
  generationId: 'l3-eoa7702-sepolia-2026-10-20',
  policyVersion: 1,
  policy,
  policyHash: hashLevel3PolicyStruct(policy),
  spender: SPENDER,
  spenderSalt: eoa7702SpenderSalt(SEPOLIA, OWNER, 1),
  spenderCodeHash: keccak256(CODE.spender),
  status: 'ACTIVE',
}
const config: Eoa7702Config = {
  chainId: SEPOLIA,
  generationId: entry.generationId,
  policyId: 'level3-eoa7702-sepolia',
  binding: eoa7702Terms().binding,
  codeHashes: { entryPoint: keccak256('0x01'), paymaster: keccak256('0x02'), permit2: keccak256('0x03') },
  policyFactory: { address: FACTORY, codeHash: keccak256(CODE.factory) },
  tokens: [
    { chainId: SEPOLIA, address: TOKEN, runtimeCodeHash: keccak256(CODE.token), approveSemantics: 'REVERTS_ON_FAILURE', admissionEvidence: 'test/level3/Eoa7702TokenAdmission.t.sol', reviewedAt: '2026-10-20', proxy: null },
  ],
  policyTemplate: {
    version: 1,
    token: TOKEN,
    treasury: policy.treasury,
    operator: policy.operator,
    guardian: policy.guardian,
    maxPerOperation: policy.maxPerOperation,
    maxPerDay: policy.maxPerDay,
    lifetimeBudget: policy.lifetimeBudget,
    policyTtlSeconds: 2_592_000,
    permittedOperations: policy.permittedOperations,
  },
  issuance: { planTtlSeconds: 900, minActiveWindowSeconds: 3_600, confirmations: 2 },
}

interface World {
  now: bigint
  erc20: bigint
  activated: boolean
  tokenCode: Hex
  finalized: bigint
  logs: Record<string, unknown>[]
}
let world: World
let postgres: LocalPostgres
let pool: pg.Pool
let store: PostgresEoa7702Store
let ids = 0

function reads(): Eoa7702IssuanceReads {
  const code: Record<string, Hex> = { [FACTORY.toLowerCase()]: CODE.factory, [SPENDER.toLowerCase()]: CODE.spender }
  return {
    getCode: async (address: Address) => (address.toLowerCase() === TOKEN.toLowerCase() ? world.tokenCode : code[address.toLowerCase()]),
    getStorageAt: async () => undefined,
    predictPolicySpender: async () => SPENDER,
    spenderState: async () => ({ policyHash: entry.policyHash, activated: world.activated, revoked: false }),
    timestamp: async () => world.now,
    issuanceAllowances: async () => ({ erc20: world.erc20, permit2Nonce: 0n }),
    expiryProof: async ({ owner, entryPoint, chainId }) => ({ chainId, account: owner, entryPoint, blockHash: `0x${'f1'.repeat(32)}`, timestamp: world.finalized, nonce: 0n }),
  }
}

function issuer(overrides: { registryEntry?: Eoa7702RegistryEntry | null; allowed?: string[] } = {}) {
  return createEoa7702Issuer({
    settings: { config, allowedSenders: new Set((overrides.allowed ?? [OWNER]).map((a) => a.toLowerCase())) },
    registry: { find: async () => (overrides.registryEntry === undefined ? entry : overrides.registryEntry) },
    store,
    reads: reads(),
    planTokenSecret: SECRET,
    newPlanId: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
    log: (event) => world.logs.push(event),
  })
}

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
  world = { now: CREATED_AT, erc20: 0n, activated: false, tokenCode: CODE.token, finalized: CREATED_AT, logs: [] }
})

describe('createEoa7702Issuer', () => {
  it('issues the three-call plan for the EOA owner and returns a token stored only as a hash', async () => {
    const issued = await issuer()({ owner: OWNER, sessionId: SESSION })
    expect(issued.reused).toBe(false)
    expect(issued.record.plan.owner).toBe(OWNER)
    expect(issued.record.plan.policy.owner).toBe(OWNER)
    expect(issued.record.plan.calls).toHaveLength(3)
    expect(issued.record.plan.spenderCodeHash).toBe(keccak256(CODE.spender))
    expect(issued.record.planTokenHash).toBe(eoa7702PlanTokenHash(issued.planToken))
    expect(issued.planToken).toBe(eoa7702PlanToken(SECRET, SESSION, issued.record.plan.planId))
    expect(JSON.stringify(world.logs)).not.toContain(issued.planToken)
    expect(JSON.stringify(world.logs)).not.toContain(SESSION)
  })

  it('issues the reset-first four-call plan over an existing allowance', async () => {
    world.erc20 = 9n
    expect((await issuer()({ owner: OWNER, sessionId: SESSION })).record.plan.calls).toHaveLength(4)
  })

  it('derives tokens no other key or session can predict', async () => {
    const issued = await issuer()({ owner: OWNER, sessionId: SESSION })
    const planId = issued.record.plan.planId
    expect(eoa7702PlanToken(new Uint8Array(32).fill(8), SESSION, planId)).not.toBe(issued.planToken)
    expect(eoa7702PlanToken(SECRET, OTHER_SESSION, planId)).not.toBe(issued.planToken)
  })

  it('reuses the open plan and its token for the same session without issuing another', async () => {
    const first = await issuer()({ owner: OWNER, sessionId: SESSION })
    const again = await issuer()({ owner: OWNER, sessionId: SESSION })
    expect(again.reused).toBe(true)
    expect(again.record.plan.planId).toBe(first.record.plan.planId)
    expect(again.planToken).toBe(first.planToken)
    const rows = await pool.query('SELECT plan_id FROM level3_eoa7702_plans')
    expect(rows.rows).toHaveLength(1)
  })

  it('refuses another session while the plan is open', async () => {
    await issuer()({ owner: OWNER, sessionId: SESSION })
    await expect(issuer()({ owner: OWNER, sessionId: OTHER_SESSION })).rejects.toThrow('PLAN_OPEN_IN_ANOTHER_SESSION')
  })

  it.each<[string, () => Promise<unknown>, string]>([
    ['an owner outside the allow-list', () => issuer({ allowed: [SPENDER] })({ owner: OWNER, sessionId: SESSION }), 'SENDER_NOT_ALLOWED'],
    ['an unregistered owner', () => issuer({ registryEntry: null })({ owner: OWNER, sessionId: SESSION }), 'OWNER_NOT_REGISTERED'],
    ['a missing session', () => issuer()({ owner: OWNER, sessionId: 'short' }), 'SESSION_REQUIRED'],
  ])('refuses %s', async (_name, run, code) => {
    await expect(run()).rejects.toThrow(code)
  })

  it('should refuse a registry entry without a pinned spender codehash', async () => {
    const { spenderCodeHash: _pinned, ...unpinned } = entry
    await expect(issuer({ registryEntry: unpinned })({ owner: OWNER, sessionId: SESSION })).rejects.toThrow('SPENDER_CODE_HASH_UNPINNED')
  })

  it('should refuse when the spender runtime no longer matches the pinned codehash', async () => {
    await expect(issuer({ registryEntry: { ...entry, spenderCodeHash: keccak256('0x6007') } })({ owner: OWNER, sessionId: SESSION })).rejects.toThrow(
      'REGISTRY_ENTRY_UNVERIFIED',
    )
    expect(world.logs).toContainEqual({ event: 'level3-eoa7702-registry-unverified', codes: ['SPENDER_CODE_HASH_MISMATCH'] })
  })

  it('refuses when the token code no longer matches its admission', async () => {
    world.tokenCode = '0x60'
    await expect(issuer()({ owner: OWNER, sessionId: SESSION })).rejects.toThrow('REGISTRY_ENTRY_UNVERIFIED')
    expect(world.logs).toContainEqual({ event: 'level3-eoa7702-registry-unverified', codes: ['TOKEN_CODE_MISMATCH'] })
  })

  it('refuses an already active Policy', async () => {
    world.activated = true
    await expect(issuer()({ owner: OWNER, sessionId: SESSION })).rejects.toThrow('POLICY_ALREADY_ACTIVE')
  })

  it('refuses when the Policy expires too soon for the active window', async () => {
    world.now = BigInt(policy.expiration) - 3_600n
    await expect(issuer()({ owner: OWNER, sessionId: SESSION })).rejects.toThrow('POLICY_EXPIRY_TOO_CLOSE')
  })

  it('replaces an expired open plan only with a finalized proof', async () => {
    const first = await issuer()({ owner: OWNER, sessionId: SESSION })
    world.now = CREATED_AT + 1_000n
    await expect(issuer()({ owner: OWNER, sessionId: SESSION })).rejects.toThrow('PLAN_RECOVERY_PENDING')
    world.finalized = CREATED_AT + 1_000n
    const next = await issuer()({ owner: OWNER, sessionId: SESSION })
    expect(next.record.plan.planId).not.toBe(first.record.plan.planId)
    expect((await store.get(first.record.plan.planId)).state).toBe('EXPIRED')
  })

  it('lets another session replace an expired plan only after the same finalized proof', async () => {
    const first = await issuer()({ owner: OWNER, sessionId: SESSION })
    world.now = CREATED_AT + 1_000n
    await expect(issuer()({ owner: OWNER, sessionId: OTHER_SESSION })).rejects.toThrow('PLAN_RECOVERY_PENDING')
    expect((await store.get(first.record.plan.planId)).state).toBe('ISSUED')
    world.finalized = CREATED_AT + 1_000n
    const next = await issuer()({ owner: OWNER, sessionId: OTHER_SESSION })
    expect(next.record.plan.planId).not.toBe(first.record.plan.planId)
    expect(next.planToken).toBe(eoa7702PlanToken(SECRET, OTHER_SESSION, next.record.plan.planId))
    expect((await store.get(first.record.plan.planId)).state).toBe('EXPIRED')
  })
})
