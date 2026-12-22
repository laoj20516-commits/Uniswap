import pg from 'pg'
import { getAddress, keccak256, type Address, type Hex } from 'viem'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { hashLevel3PolicyStruct } from '../src/level3/policy.js'
import { AMBIRE_ACCOUNT_7702_SEPOLIA, delegationDesignator } from '../src/level3/eoa7702/ambireAccount7702.js'
import {
  PostgresEoa7702Registry,
  eoa7702SpenderSalt,
  verifyEoa7702RegistryEntry,
  type Eoa7702RegistryInput,
  type Eoa7702RegistryReads,
} from '../src/level3/eoa7702/eoa7702Registry.js'
import type { Eoa7702AdmittedToken } from '../src/level3/eoa7702/tokenAdmission.js'
import { startLocalPostgres, type LocalPostgres } from '../scripts/pglite.js'
import { OWNER, SEPOLIA, SPENDER, TOKEN, eoa7702Terms } from './eoa7702Fixtures.js'

const FACTORY = getAddress('0x320699C41b8e9a03579D2E51B2768549797a87F4')
const FACTORY_CODE: Hex = '0x6080604052600436'
const TOKEN_CODE: Hex = '0x60806040526004361061'
const SPENDER_CODE: Hex = '0x608060405260043610610'

function entry(overrides: Partial<Eoa7702RegistryInput> = {}): Eoa7702RegistryInput {
  const policy = eoa7702Terms().policy
  return {
    chainId: SEPOLIA,
    owner: OWNER,
    generationId: 'l3-eoa7702-sepolia-2026-10-20',
    policyVersion: 1,
    policy,
    policyHash: hashLevel3PolicyStruct(policy),
    spender: SPENDER,
    spenderSalt: eoa7702SpenderSalt(SEPOLIA, OWNER, 1),
    spenderCodeHash: keccak256(SPENDER_CODE),
    ...overrides,
  }
}

const admitted: Eoa7702AdmittedToken = {
  chainId: SEPOLIA,
  address: TOKEN,
  runtimeCodeHash: keccak256(TOKEN_CODE),
  approveSemantics: 'REVERTS_ON_FAILURE',
  admissionEvidence: 'test/level3/Eoa7702TokenAdmission.t.sol',
  reviewedAt: '2026-10-20',
  proxy: null,
}

const config = {
  chainId: SEPOLIA,
  generationId: 'l3-eoa7702-sepolia-2026-10-20',
  binding: eoa7702Terms().binding,
  policyFactory: { address: FACTORY, codeHash: keccak256(FACTORY_CODE) },
  tokens: [admitted],
}

function reads(overrides: Partial<{ code: Record<string, Hex>; predicted: Address; policyHash: Hex; revoked: boolean }> = {}): Eoa7702RegistryReads {
  const code: Record<string, Hex> = {
    [FACTORY.toLowerCase()]: FACTORY_CODE,
    [TOKEN.toLowerCase()]: TOKEN_CODE,
    [SPENDER.toLowerCase()]: SPENDER_CODE,
    ...overrides.code,
  }
  return {
    getCode: async (address) => code[address.toLowerCase()],
    getStorageAt: async () => undefined,
    predictPolicySpender: async () => overrides.predicted ?? SPENDER,
    spenderState: async () => ({ policyHash: overrides.policyHash ?? entry().policyHash, activated: false, revoked: overrides.revoked ?? false }),
  }
}

describe('verifyEoa7702RegistryEntry', () => {
  it('accepts a spender deployed by the trusted factory for an EOA owner and an admitted token', async () => {
    const result = await verifyEoa7702RegistryEntry(entry(), config, reads())
    expect(result).toEqual({ ok: true, spenderCodeHash: keccak256(SPENDER_CODE), tokenCodeHash: keccak256(TOKEN_CODE) })
  })

  it('accepts an owner already delegated to the configured implementation', async () => {
    const result = await verifyEoa7702RegistryEntry(entry(), config, reads({ code: { [OWNER.toLowerCase()]: delegationDesignator(AMBIRE_ACCOUNT_7702_SEPOLIA) } }))
    expect(result.ok).toBe(true)
  })

  it.each<[string, Partial<Eoa7702RegistryInput>, Parameters<typeof reads>[0], string]>([
    ['an owner that is a contract account', {}, { code: { [OWNER.toLowerCase()]: '0x6080604052' } }, 'OWNER_NOT_EOA'],
    ['a token that is not admitted', { policy: { ...eoa7702Terms().policy, token: SPENDER } }, {}, 'REGISTRY_POLICY_HASH_MISMATCH'],
    ['a factory with other code', {}, { code: { [FACTORY.toLowerCase()]: '0x60' } }, 'POLICY_FACTORY_CODE_MISMATCH'],
    ['a token whose code changed', {}, { code: { [TOKEN.toLowerCase()]: '0x60' } }, 'TOKEN_CODE_MISMATCH'],
    ['a spender the factory did not predict', {}, { predicted: getAddress('0x9999999999999999999999999999999999999999') }, 'SPENDER_PROVENANCE_MISMATCH'],
    ['a spender with another policy hash', {}, { policyHash: `0x${'ab'.repeat(32)}` }, 'SPENDER_POLICY_HASH_MISMATCH'],
    ['a revoked spender', {}, { revoked: true }, 'SPENDER_REVOKED'],
    ['an owner other than the Policy owner', { owner: SPENDER }, {}, 'REGISTRY_OWNER_MISMATCH'],
    ['a salt from another domain', { spenderSalt: `0x${'01'.repeat(32)}` }, {}, 'REGISTRY_SALT_MISMATCH'],
    ['a spender whose runtime differs from the pinned codehash', {}, { code: { [SPENDER.toLowerCase()]: `${SPENDER_CODE}00` } }, 'SPENDER_CODE_HASH_MISMATCH'],
  ])('refuses %s', async (_name, change, readChange, code) => {
    const result = await verifyEoa7702RegistryEntry(entry(change), config, reads(readChange))
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.errors).toContain(code)
  })

  it('refuses a Policy on a token that is not admitted (D6 option A)', async () => {
    const policy = { ...eoa7702Terms().policy, token: SPENDER }
    const result = await verifyEoa7702RegistryEntry(entry({ policy, policyHash: hashLevel3PolicyStruct(policy) }), config, reads())
    expect(result).toEqual({ ok: false, errors: ['TOKEN_NOT_ADMITTED'] })
  })
})

describe('PostgresEoa7702Registry', () => {
  let postgres: LocalPostgres
  let pool: pg.Pool
  let registry: PostgresEoa7702Registry

  beforeAll(async () => {
    postgres = await startLocalPostgres()
    pool = new pg.Pool({ connectionString: postgres.databaseUrl, max: 1 })
    const { applySchema } = await import('../src/db/migrate.js')
    await applySchema(pool, { reset: false })
    registry = new PostgresEoa7702Registry(pool)
  }, 60_000)
  afterAll(async () => {
    await pool?.end()
    await postgres?.close()
  })
  beforeEach(async () => {
    await pool.query('TRUNCATE level3_eoa7702_registry')
  })

  it('registers idempotently and finds the active entry', async () => {
    await registry.register(entry())
    await registry.register(entry())
    expect((await registry.find(SEPOLIA, OWNER))?.spender).toBe(SPENDER)
  })

  it('never overwrites an existing entry with a different spender', async () => {
    await registry.register(entry())
    await expect(registry.register(entry({ spender: getAddress('0x9999999999999999999999999999999999999999') }))).rejects.toThrow(
      'REGISTRY_CONFLICT',
    )
  })

  it('refuses a spender already registered for another owner', async () => {
    await registry.register(entry())
    const other = getAddress('0x2222222222222222222222222222222222222222')
    const policy = { ...eoa7702Terms().policy, owner: other }
    await expect(
      registry.register(entry({ owner: other, policy, policyHash: hashLevel3PolicyStruct(policy), spenderSalt: eoa7702SpenderSalt(SEPOLIA, other, 1) })),
    ).rejects.toThrow('REGISTRY_CONFLICT')
  })

  it('returns the highest active version and skips retired ones', async () => {
    await registry.register(entry())
    const policy = { ...eoa7702Terms().policy, version: 2 }
    const second = getAddress('0x3333333333333333333333333333333333333333')
    await registry.register(entry({ policyVersion: 2, policy, policyHash: hashLevel3PolicyStruct(policy), spender: second, spenderSalt: eoa7702SpenderSalt(SEPOLIA, OWNER, 2) }))
    expect((await registry.find(SEPOLIA, OWNER))?.policyVersion).toBe(2)
    await registry.retire(SEPOLIA, OWNER, 2)
    expect((await registry.find(SEPOLIA, OWNER))?.policyVersion).toBe(1)
  })

  it('should store the pinned spender codehash and refuse a registration without one', async () => {
    await registry.register(entry())
    expect((await registry.find(SEPOLIA, OWNER))?.spenderCodeHash).toBe(keccak256(SPENDER_CODE))
    const { spenderCodeHash: _pinned, ...unpinned } = entry()
    await expect(registry.register(unpinned)).rejects.toThrow('REGISTRY_CODE_HASH_REQUIRED')
    await expect(registry.register(entry({ spenderCodeHash: keccak256('0x01') }))).rejects.toThrow('REGISTRY_CONFLICT')
  })

  describe('pinSpenderCodeHash on a row registered before pinning', () => {
    async function legacyRow() {
      await registry.register(entry())
      await pool.query('UPDATE level3_eoa7702_registry SET spender_code_hash = NULL')
      const row = await registry.find(SEPOLIA, OWNER)
      if (row === null) throw new Error('missing row')
      expect(row.spenderCodeHash).toBeUndefined()
      return row
    }

    it('should pin once and accept the same pin again', async () => {
      const row = await legacyRow()
      expect((await registry.pinSpenderCodeHash(row, keccak256(SPENDER_CODE))).spenderCodeHash).toBe(keccak256(SPENDER_CODE))
      expect((await registry.pinSpenderCodeHash(row, keccak256(SPENDER_CODE))).spenderCodeHash).toBe(keccak256(SPENDER_CODE))
    })

    it('should never replace an existing pin', async () => {
      const row = await legacyRow()
      await registry.pinSpenderCodeHash(row, keccak256(SPENDER_CODE))
      await expect(registry.pinSpenderCodeHash(row, keccak256('0x01'))).rejects.toThrow('REGISTRY_CONFLICT')
      expect((await registry.find(SEPOLIA, OWNER))?.spenderCodeHash).toBe(keccak256(SPENDER_CODE))
    })

    it('should not pin a row registered for another spender', async () => {
      const row = await legacyRow()
      await expect(
        registry.pinSpenderCodeHash({ ...row, spender: getAddress('0x9999999999999999999999999999999999999999') }, keccak256(SPENDER_CODE)),
      ).rejects.toThrow('REGISTRY_CONFLICT')
      expect((await registry.find(SEPOLIA, OWNER))?.spenderCodeHash).toBeUndefined()
    })
  })

  it('treats a row whose stored policy no longer hashes to its policy hash as corrupt', async () => {
    await registry.register(entry())
    await pool.query("UPDATE level3_eoa7702_registry SET policy = replace(policy, '5000000', '9000000')")
    await expect(registry.find(SEPOLIA, OWNER)).rejects.toThrow('REGISTRY_CORRUPT')
  })
})
