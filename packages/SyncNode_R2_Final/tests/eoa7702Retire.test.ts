import pg from 'pg'
import { getAddress, keccak256, type Address, type Hex } from 'viem'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { hashLevel3PolicyStruct, type Level3Policy } from '../src/level3/policy.js'
import { PostgresEoa7702Registry, eoa7702SpenderSalt, type Eoa7702RegistryInput } from '../src/level3/eoa7702/eoa7702Registry.js'
import {
  checkEoa7702Retirement,
  parseEoa7702RetireTarget,
  retireEoa7702Spender,
  type Eoa7702RetireReads,
  type Eoa7702RetireSpenderState,
  type Eoa7702RetireTarget,
} from '../src/level3/eoa7702/eoa7702Retire.js'
import { startLocalPostgres, type LocalPostgres } from '../scripts/pglite.js'
import { OWNER, SEPOLIA, eoa7702Terms } from './eoa7702Fixtures.js'

const V1 = getAddress('0x8a73F9097727B3501DBA26D632CaF178c5dAB662')
const V2 = getAddress('0xD2FB33fEFF42f2802D9f9841F30199a9443Ade29')
const V2_CODE: Hex = '0x6080604052348015600e575f5ffd5b50'
const FINALIZED = { number: 11_963_500n, hash: `0x${'8c'.repeat(32)}` as Hex }

const policyV1: Level3Policy = { ...eoa7702Terms().policy, version: 1, expiration: 1_795_132_800 }
const policyV2: Level3Policy = { ...eoa7702Terms().policy, version: 2, expiration: 1_795_219_200 }

function row(version: 1 | 2): Eoa7702RegistryInput {
  const policy = version === 1 ? policyV1 : policyV2
  return {
    chainId: SEPOLIA,
    owner: OWNER,
    generationId: 'l3-eoa7702-sepolia-2026-10-20',
    policyVersion: version,
    policy,
    policyHash: hashLevel3PolicyStruct(policy),
    spender: version === 1 ? V1 : V2,
    spenderSalt: eoa7702SpenderSalt(SEPOLIA, OWNER, version),
    spenderCodeHash: version === 1 ? keccak256('0x01') : keccak256(V2_CODE),
  }
}

const target: Eoa7702RetireTarget = { chainId: SEPOLIA, owner: OWNER, spender: V1, policyVersion: 1, successorSpender: V2 }

interface World {
  chainId: number
  spenders: Record<string, Eoa7702RetireSpenderState>
  permit2: Record<string, { amount: bigint; expiration: bigint }>
  erc20: bigint
  code: Record<string, Hex | null>
}

function world(change: (w: World) => void = () => {}): World {
  const w: World = {
    chainId: SEPOLIA,
    spenders: {
      [V1.toLowerCase()]: { policyHash: hashLevel3PolicyStruct(policyV1), activated: true, paused: false, revoked: true, spentLifetime: 0n },
      [V2.toLowerCase()]: { policyHash: hashLevel3PolicyStruct(policyV2), activated: true, paused: false, revoked: false, spentLifetime: 0n },
    },
    permit2: {
      [V1.toLowerCase()]: { amount: 0n, expiration: 1_795_132_800n },
      [V2.toLowerCase()]: { amount: 5_000_000n, expiration: 1_795_219_200n },
    },
    erc20: 5_000_000n,
    code: { [V2.toLowerCase()]: keccak256(V2_CODE) },
  }
  change(w)
  return w
}

function reads(w: World, blocks: bigint[] = []): Eoa7702RetireReads {
  const lookup = <T>(table: Record<string, T>, address: Address): T => {
    const value = table[address.toLowerCase()]
    if (value === undefined) throw new Error(`unexpected read of ${address}`)
    return value
  }
  return {
    chainId: async () => w.chainId,
    finalizedBlock: async () => FINALIZED,
    spenderState: async (spender, at) => (blocks.push(at), lookup(w.spenders, spender)),
    permit2Allowance: async ({ spender }, at) => (blocks.push(at), lookup(w.permit2, spender)),
    erc20Allowance: async (_args, at) => (blocks.push(at), w.erc20),
    codeHash: async (address, at) => (blocks.push(at), w.code[address.toLowerCase()] ?? null),
  }
}

describe('parseEoa7702RetireTarget', () => {
  const raw = { chainId: '11155111', owner: OWNER, spender: V1, policyVersion: '1', successorSpender: V2 }

  it('should treat string and number ids alike', () => {
    expect(parseEoa7702RetireTarget(raw)).toEqual(parseEoa7702RetireTarget({ ...raw, chainId: 11155111, policyVersion: 1 }))
    expect(parseEoa7702RetireTarget(raw)).toEqual(target)
  })

  it.each<[string, Partial<Record<keyof typeof raw, unknown>>, string]>([
    ['an empty chain id', { chainId: '' }, 'RETIRE_INPUT_INVALID:chainId'],
    ['a zero version', { policyVersion: '0' }, 'RETIRE_INPUT_INVALID:policyVersion'],
    ['a padded version', { policyVersion: '01' }, 'RETIRE_INPUT_INVALID:policyVersion'],
    ['a fractional version', { policyVersion: 1.5 }, 'RETIRE_INPUT_INVALID:policyVersion'],
    ['a missing owner', { owner: undefined }, 'RETIRE_INPUT_INVALID:owner'],
    ['a truncated spender', { spender: V1.slice(0, 41) }, 'RETIRE_INPUT_INVALID:spender'],
    ['a spender with a broken checksum', { spender: `0x8A73${V1.slice(6)}` }, 'RETIRE_INPUT_INVALID:spender'],
    ['a successor equal to the target', { successorSpender: V1.toLowerCase() }, 'RETIRE_INPUT_INVALID:successorSpender'],
  ])('should refuse %s', (_name, change, code) => {
    expect(() => parseEoa7702RetireTarget({ ...raw, ...change })).toThrow(code)
  })
})

describe('eoa7702 registry retirement', () => {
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
    await registry.register(row(1))
    await registry.register(row(2))
    // v1 was registered before codehash pinning existed.
    await pool.query('UPDATE level3_eoa7702_registry SET spender_code_hash = NULL WHERE policy_version = 1')
  })

  async function statuses(): Promise<Record<number, string>> {
    const rows = await registry.list(SEPOLIA, OWNER)
    return Object.fromEntries(rows.map((entry) => [entry.policyVersion, `${entry.status}:${entry.spenderCodeHash ?? 'unpinned'}`]))
  }
  const untouched = { 1: 'ACTIVE:unpinned', 2: `ACTIVE:${keccak256(V2_CODE)}` }

  it('should only check by default and leave the registry unchanged', async () => {
    const beforeWrite = vi.fn(async () => {})
    const result = await retireEoa7702Spender({ target, expectedChainId: SEPOLIA, write: false }, { registry, reads: reads(world()), beforeWrite })
    expect(result).toMatchObject({ status: 'CHECKED', wouldRetire: true })
    expect(beforeWrite).not.toHaveBeenCalled()
    expect(await statuses()).toEqual(untouched)
  })

  it('should read every on-chain fact at the same finalized block', async () => {
    const blocks: bigint[] = []
    const check = await checkEoa7702Retirement(target, SEPOLIA, { registry, reads: reads(world(), blocks) })
    expect(check.ok).toBe(true)
    expect(blocks.length).toBe(6)
    expect(new Set(blocks)).toEqual(new Set([FINALIZED.number]))
    if (check.ok) expect(check.evidence.finalizedBlock).toEqual(FINALIZED)
  })

  it('should back up, then retire only the target row, keeping the successor and its pin', async () => {
    const order: string[] = []
    const beforeWrite = vi.fn(async () => {
      order.push(`backup:${(await statuses())[1]}`)
    })
    const result = await retireEoa7702Spender({ target, expectedChainId: SEPOLIA, write: true }, { registry, reads: reads(world()), beforeWrite })
    expect(result.status).toBe('RETIRED')
    expect(order).toEqual(['backup:ACTIVE:unpinned'])
    expect(await statuses()).toEqual({ 1: 'RETIRED:unpinned', 2: `ACTIVE:${keccak256(V2_CODE)}` })
    expect((await registry.find(SEPOLIA, OWNER))?.spender).toBe(V2)
  })

  it('should be idempotent: a second run changes nothing and takes no new backup', async () => {
    await retireEoa7702Spender({ target, expectedChainId: SEPOLIA, write: true }, { registry, reads: reads(world()), beforeWrite: async () => {} })
    const beforeWrite = vi.fn(async () => {})
    const again = await retireEoa7702Spender({ target, expectedChainId: SEPOLIA, write: true }, { registry, reads: reads(world()), beforeWrite })
    expect(again.status).toBe('UNCHANGED')
    expect(beforeWrite).not.toHaveBeenCalled()
    expect(await statuses()).toEqual({ 1: 'RETIRED:unpinned', 2: `ACTIVE:${keccak256(V2_CODE)}` })
  })

  it.each<[string, Partial<Eoa7702RetireTarget>, (w: World) => void, string]>([
    ['an RPC on another chain', {}, (w) => void (w.chainId = 1), 'RETIRE_RPC_CHAIN_MISMATCH'],
    ['another owner', { owner: getAddress('0x2222222222222222222222222222222222222222') }, () => {}, 'RETIRE_TARGET_NOT_REGISTERED'],
    ['another version', { policyVersion: 3 }, () => {}, 'RETIRE_TARGET_NOT_REGISTERED'],
    ['a spender one character off', { spender: getAddress('0x8a73F9097727B3501DBA26D632CaF178c5dAB663') }, () => {}, 'RETIRE_TARGET_SPENDER_MISMATCH'],
    ['another successor', { successorSpender: getAddress('0x3333333333333333333333333333333333333333') }, () => {}, 'RETIRE_SUCCESSOR_MISMATCH'],
    ['a target that is not revoked', {}, (w) => void (w.spenders[V1.toLowerCase()]!.revoked = false), 'RETIRE_TARGET_NOT_REVOKED'],
    ['a target only paused', {}, (w) => void Object.assign(w.spenders[V1.toLowerCase()]!, { revoked: false, paused: true }), 'RETIRE_TARGET_NOT_REVOKED'],
    ['a target with Permit2 allowance left', {}, (w) => void (w.permit2[V1.toLowerCase()]!.amount = 1n), 'RETIRE_TARGET_PERMIT2_NOT_ZERO'],
    ['a target with another policy hash', {}, (w) => void (w.spenders[V1.toLowerCase()]!.policyHash = `0x${'ab'.repeat(32)}`), 'RETIRE_TARGET_POLICY_HASH_MISMATCH'],
    ['a successor not activated', {}, (w) => void (w.spenders[V2.toLowerCase()]!.activated = false), 'RETIRE_SUCCESSOR_NOT_ACTIVATED'],
    ['a paused successor', {}, (w) => void (w.spenders[V2.toLowerCase()]!.paused = true), 'RETIRE_SUCCESSOR_PAUSED'],
    ['a revoked successor', {}, (w) => void (w.spenders[V2.toLowerCase()]!.revoked = true), 'RETIRE_SUCCESSOR_REVOKED'],
    ['a successor running other code', {}, (w) => void (w.code[V2.toLowerCase()] = keccak256('0x02')), 'RETIRE_SUCCESSOR_CODE_HASH_MISMATCH'],
    ['a successor without code', {}, (w) => void (w.code[V2.toLowerCase()] = null), 'RETIRE_SUCCESSOR_CODE_HASH_MISMATCH'],
    ['a successor Permit2 allowance below its remaining budget', {}, (w) => void (w.permit2[V2.toLowerCase()]!.amount = 4_999_999n), 'RETIRE_SUCCESSOR_PERMIT2_UNEXPECTED'],
    ['a successor Permit2 allowance with another expiry', {}, (w) => void (w.permit2[V2.toLowerCase()]!.expiration = 1_795_132_800n), 'RETIRE_SUCCESSOR_PERMIT2_UNEXPECTED'],
    ['a shared ERC-20 allowance below the successor allowance', {}, (w) => void (w.erc20 = 4_999_999n), 'RETIRE_SUCCESSOR_ERC20_ALLOWANCE_LOW'],
  ])('should refuse %s and write nothing', async (_name, change, worldChange, code) => {
    const beforeWrite = vi.fn(async () => {})
    await expect(
      retireEoa7702Spender({ target: { ...target, ...change }, expectedChainId: SEPOLIA, write: true }, { registry, reads: reads(world(worldChange)), beforeWrite }),
    ).rejects.toThrow(code)
    expect(beforeWrite).not.toHaveBeenCalled()
    expect(await statuses()).toEqual(untouched)
  })

  it('should refuse a target on a chain other than the expected one before any read', async () => {
    const r = reads(world())
    const chainId = vi.spyOn(r, 'chainId')
    await expect(checkEoa7702Retirement({ ...target, chainId: 1 }, SEPOLIA, { registry, reads: r })).resolves.toEqual({ ok: false, errors: ['RETIRE_CHAIN_MISMATCH'] })
    expect(chainId).not.toHaveBeenCalled()
  })

  it('should accept a successor that has pulled, when its allowance is the remaining budget', async () => {
    const pulled = world((w) => {
      w.spenders[V2.toLowerCase()]!.spentLifetime = 1_000_000n
      w.permit2[V2.toLowerCase()]!.amount = 4_000_000n
      w.erc20 = 4_000_000n
    })
    expect((await checkEoa7702Retirement(target, SEPOLIA, { registry, reads: reads(pulled) })).ok).toBe(true)
  })

  it.each<[string, string]>([
    ['retired', "UPDATE level3_eoa7702_registry SET status='RETIRED' WHERE policy_version = 2"],
    ['unpinned', 'UPDATE level3_eoa7702_registry SET spender_code_hash = NULL WHERE policy_version = 2'],
  ])('should refuse when the successor row is %s', async (_name, sql) => {
    await pool.query(sql)
    const result = await checkEoa7702Retirement(target, SEPOLIA, { registry, reads: reads(world()) })
    expect(result.ok).toBe(false)
  })

  describe('retireExact', () => {
    const successor = { policyVersion: 2, spender: V2, spenderCodeHash: keccak256(V2_CODE) }

    it('should not write when the spender differs from the stored row', async () => {
      await expect(
        registry.retireExact({ chainId: SEPOLIA, owner: OWNER, policyVersion: 1, spender: V2 }, successor),
      ).rejects.toThrow('REGISTRY_CONFLICT')
      expect(await statuses()).toEqual(untouched)
    })

    it('should not write when the successor pin changed in between', async () => {
      await expect(
        registry.retireExact({ chainId: SEPOLIA, owner: OWNER, policyVersion: 1, spender: V1 }, { ...successor, spenderCodeHash: keccak256('0x02') }),
      ).rejects.toThrow('REGISTRY_CONFLICT')
      expect(await statuses()).toEqual(untouched)
    })

    it('should retire once and report an already retired row as unchanged', async () => {
      const exact = { chainId: SEPOLIA, owner: OWNER, policyVersion: 1, spender: V1 }
      expect(await registry.retireExact(exact, successor)).toBe('RETIRED')
      expect(await registry.retireExact(exact, successor)).toBe('UNCHANGED')
      expect(await statuses()).toEqual({ 1: 'RETIRED:unpinned', 2: `ACTIVE:${keccak256(V2_CODE)}` })
    })
  })
})
