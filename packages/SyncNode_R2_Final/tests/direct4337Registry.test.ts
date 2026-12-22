import pg from 'pg'
import { keccak256, type Address, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { startLocalPostgres, type LocalPostgres } from '../scripts/pglite.js'
import { applySchema } from '../src/db/migrate.js'
import type { Direct4337Record } from '../src/level3/direct4337.js'
import { resolveDirect4337Settings, type Direct4337Settings } from '../src/level3/direct4337Config.js'
import { createDirect4337Issuer, type Direct4337IssuerDeps } from '../src/level3/direct4337Issuance.js'
import { createDirect4337Plan, type Direct4337Plan } from '../src/level3/direct4337Plan.js'
import {
  PostgresDirect4337Registry,
  direct4337SpenderSalt,
  verifyDirect4337RegistryEntry,
  type Direct4337RegistryInput,
} from '../src/level3/direct4337Registry.js'
import { hashLevel3PolicyStruct, type Level3Policy } from '../src/level3/policy.js'
import { controlledAccountRuntimeCode, predictControlledAccount } from '../src/sponsored/accounts.js'
import { ENTRY_POINT_V07 } from '../src/sponsored/plan.js'

const signerKey: Hex = `0x${'22'.repeat(32)}`
const controller = privateKeyToAccount(`0x${'11'.repeat(32)}`).address
const address = (n: number): Address => `0x${n.toString(16).padStart(40, '0')}`
const factory = address(1),
  implementation = address(2),
  paymaster = address(3),
  permit2 = address(4),
  policyFactory = address(5),
  token = address(6),
  spender = address(10)
const executionAccount = predictControlledAccount({ factory, implementation, controller })
const NOW = 1_800_000_000n

/** Distinct runtime code per contract, so every pin is a real keccak of what getCode returns. */
const codes = new Map<string, Hex>([
  [ENTRY_POINT_V07.toLowerCase(), '0x6001'],
  [implementation.toLowerCase(), '0x6002'],
  [paymaster.toLowerCase(), '0x6003'],
  [permit2.toLowerCase(), '0x6004'],
  [policyFactory.toLowerCase(), '0x6005'],
  [token.toLowerCase(), '0x6006'],
  [spender.toLowerCase(), '0x6010'],
  [executionAccount.toLowerCase(), controlledAccountRuntimeCode(implementation)],
])
const hashOf = (a: Address): Hex => keccak256(codes.get(a.toLowerCase()) ?? '0x00')

function settingsFor(): Direct4337Settings {
  const result = resolveDirect4337Settings(
    { enabled: true, configPath: 'x', dailyBudgetWei: 10n ** 17n, maxFeeWei: 50n * 10n ** 9n },
    () =>
      JSON.stringify({
        schemaVersion: 1,
        network: 'anvil-sepolia-fork',
        chainId: 11155111,
        generation: {
          id: 'l3-gen-1',
          entryPoint: ENTRY_POINT_V07,
          factory,
          implementation,
          paymaster,
          paymasterSigner: privateKeyToAccount(signerKey).address,
          permit2,
          policyFactory,
          entryPointCodeHash: hashOf(ENTRY_POINT_V07),
          implementationCodeHash: hashOf(implementation),
          paymasterCodeHash: hashOf(paymaster),
          permit2CodeHash: hashOf(permit2),
          policyFactoryCodeHash: hashOf(policyFactory),
        },
        policyTemplate: {
          version: 1,
          token,
          treasury: address(7),
          operator: address(8),
          guardian: address(9),
          maxPerOperation: '20',
          maxPerDay: '50',
          lifetimeBudget: '100',
          policyTtlSeconds: 30 * 86_400,
          permittedOperations: `0x${'00'.repeat(32)}`,
        },
        tokens: [{ address: token, runtimeCodeHash: hashOf(token), category: 'STANDARD', reviewedAt: '2026-10-19' }],
        issuance: { planTtlSeconds: 900, minActiveWindowSeconds: 3_600, confirmations: 2 },
      }),
    {
      chainId: 11155111,
      allowedTokens: [token],
      bundlerUrl: 'http://127.0.0.1:4337',
      paymaster,
      paymasterSignerKey: signerKey,
      paymasterValiditySeconds: 600,
      paymasterVerificationGasLimit: 60_000n,
      minPaymasterStakeWei: 1n,
      globalDailyWei: 10n ** 18n,
      maxOpCostWei: 10n ** 16n,
      maxOpGas: 2_500_000n,
      maxPreVerificationGas: 200_000n,
      maxPriorityFeeWei: 3_000_000_000n,
    },
  )
  if (!result.enabled) throw new Error(`fixture settings disabled: ${result.problems.join(',')}`)
  return result.settings
}
const settings = settingsFor()

function policy(overrides: Partial<Level3Policy> = {}): Level3Policy {
  return {
    owner: executionAccount,
    token,
    permit2,
    treasury: address(7),
    operator: address(8),
    guardian: address(9),
    maxPerOperation: 20n,
    maxPerDay: 50n,
    lifetimeBudget: 100n,
    expiration: Number(NOW) + 30 * 86_400,
    mode: 'STANDING',
    permittedOperations: `0x${'00'.repeat(32)}`,
    version: 1,
    ...overrides,
  }
}

function entry(overrides: Partial<Direct4337RegistryInput> = {}): Direct4337RegistryInput {
  const p = overrides.policy ?? policy()
  return {
    chainId: 11155111,
    controller,
    executionAccount,
    generationId: 'l3-gen-1',
    policyVersion: p.version,
    policy: p,
    policyHash: hashLevel3PolicyStruct(p),
    spender,
    spenderSalt: direct4337SpenderSalt(11155111, controller, p.version),
    ...overrides,
  }
}

type Reads = Direct4337IssuerDeps['reads']

function reads(overrides: Partial<Reads> = {}, erc20Allowance = 0n): Reads {
  return {
    chainId: async () => 11155111,
    timestamp: async () => NOW,
    getCode: async (a) => codes.get(a.toLowerCase()),
    accountController: async () => controller,
    verifiedBinding: async () => settings.binding,
    nonce: async () => 0n,
    isTokenAllowed: async (chainId, a, hash) =>
      chainId === 11155111 && a.toLowerCase() === token.toLowerCase() && hash === hashOf(token),
    expiryProof: async () => {
      throw new Error('FINALITY_UNAVAILABLE')
    },
    policy: async () => ({ hash: hashLevel3PolicyStruct(policy()), activated: false, paused: false, revoked: false }),
    allowances: async () => ({ erc20: erc20Allowance, amount: 0n, expiration: 0n, nonce: 3n }),
    factoryAccountAddress: async () => executionAccount,
    predictPolicySpender: async () => spender,
    spenderState: async () => ({ policyHash: hashLevel3PolicyStruct(policy()), activated: false, revoked: false }),
    issuanceAllowances: async () => ({ erc20: erc20Allowance, permit2Nonce: 3n }),
    ...overrides,
  }
}

function record(plan: Direct4337Plan, state: Direct4337Record['state']): Direct4337Record {
  return { plan, state }
}

let postgres: LocalPostgres
let pool: pg.Pool
let registry: PostgresDirect4337Registry
beforeAll(async () => {
  postgres = await startLocalPostgres()
  pool = new pg.Pool({ connectionString: postgres.databaseUrl, max: 1 })
  await applySchema(pool, { reset: true })
  registry = new PostgresDirect4337Registry(pool)
}, 60_000)
afterAll(async () => {
  await pool?.end()
  await postgres?.close()
})
beforeEach(async () => {
  await pool.query('TRUNCATE level3_direct_registry')
})

describe('PostgresDirect4337Registry', () => {
  it('should register idempotently, find the highest active version and stop finding a retired entry', async () => {
    expect(await registry.find(11155111, controller)).toBeNull()
    const first = await registry.register(entry())
    expect(first.status).toBe('ACTIVE')
    expect(await registry.register(entry())).toEqual(first)
    const v2 = policy({ version: 2 })
    await registry.register(entry({ policy: v2, spender: address(11) }))
    expect((await registry.find(11155111, controller))?.policyVersion).toBe(2)
    await registry.retire(11155111, controller, 2)
    expect((await registry.find(11155111, controller))?.policyVersion).toBe(1)
    expect(await registry.find(1, controller)).toBeNull()
  })

  it('should refuse a conflicting entry for the same controller and version', async () => {
    await registry.register(entry())
    await expect(registry.register(entry({ generationId: 'l3-gen-2' }))).rejects.toThrow('REGISTRY_CONFLICT')
  })

  it('should refuse entries whose owner, hash, salt, version or mode are inconsistent', async () => {
    await expect(registry.register(entry({ policy: policy({ owner: controller }) }))).rejects.toThrow(
      'REGISTRY_OWNER_MISMATCH',
    )
    await expect(registry.register(entry({ policyHash: `0x${'ab'.repeat(32)}` }))).rejects.toThrow(
      'REGISTRY_POLICY_HASH_MISMATCH',
    )
    await expect(registry.register(entry({ spenderSalt: `0x${'cd'.repeat(32)}` }))).rejects.toThrow(
      'REGISTRY_SALT_MISMATCH',
    )
    await expect(registry.register(entry({ policyVersion: 9 }))).rejects.toThrow('REGISTRY_VERSION_MISMATCH')
    await expect(registry.register(entry({ policy: policy({ mode: 'PER_OPERATION' }) }))).rejects.toThrow(
      'REGISTRY_MODE_UNSUPPORTED',
    )
  })

  it('should treat a tampered stored policy as corrupt instead of trusting it', async () => {
    await registry.register(entry())
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await pool.query("UPDATE level3_direct_registry SET policy=replace(policy, '\"100\"', '\"999\"')")
    await expect(registry.find(11155111, controller)).rejects.toThrow('REGISTRY_CORRUPT')
    expect(error).toHaveBeenCalledWith(expect.stringContaining('POLICY_HASH'))
    error.mockRestore()
  })
})

describe('verifyDirect4337RegistryEntry', () => {
  it('should accept a factory-deployed account and spender and return the live spender code hash', async () => {
    expect(await verifyDirect4337RegistryEntry(entry(), settings, reads())).toEqual({
      ok: true,
      spenderCodeHash: hashOf(spender),
    })
  })

  it('should report every provenance failure instead of trusting the registry row', async () => {
    const failures = async (r: Reads, e = entry()) => {
      const result = await verifyDirect4337RegistryEntry(e, settings, r)
      return result.ok ? [] : result.errors
    }
    expect(await failures(reads(), entry({ generationId: 'other' }))).toEqual(['REGISTRY_GENERATION_MISMATCH'])
    expect(await failures(reads({ getCode: async (a) => (a === executionAccount ? '0x6099' : codes.get(a.toLowerCase())) }))).toContain(
      'ACCOUNT_NOT_DEPLOYED_OR_WRONG_GENERATION',
    )
    expect(await failures(reads({ getCode: async (a) => (a === spender ? '0x' : codes.get(a.toLowerCase())) }))).toContain(
      'SPENDER_NOT_DEPLOYED',
    )
    expect(await failures(reads({ getCode: async (a) => (a === policyFactory ? '0x6098' : codes.get(a.toLowerCase())) }))).toContain(
      'POLICY_FACTORY_CODE_MISMATCH',
    )
    expect(await failures(reads({ accountController: async () => address(55) }))).toEqual(['ACCOUNT_CONTROLLER_MISMATCH'])
    expect(await failures(reads({ factoryAccountAddress: async () => address(56) }))).toEqual(['ACCOUNT_ADDRESS_MISMATCH'])
    expect(await failures(reads({ predictPolicySpender: async () => address(57) }))).toEqual(['SPENDER_PROVENANCE_MISMATCH'])
    expect(
      await failures(reads({ spenderState: async () => ({ policyHash: `0x${'ef'.repeat(32)}`, activated: false, revoked: false }) })),
    ).toEqual(['SPENDER_POLICY_HASH_MISMATCH'])
    expect(
      await failures(
        reads({ spenderState: async () => ({ policyHash: hashLevel3PolicyStruct(policy()), activated: false, revoked: true }) }),
      ),
    ).toEqual(['SPENDER_REVOKED'])
  })
})

describe('createDirect4337Issuer', () => {
  function issuer(overrides: Partial<Direct4337IssuerDeps> = {}, chain: Reads = reads()) {
    const newPlanId = vi.fn(() => `plan-${newPlanId.mock.calls.length}`)
    const issue = createDirect4337Issuer({
      settings,
      registry: { find: async (chainId, c) => (chainId === 11155111 && c === controller ? { ...entry(), status: 'ACTIVE' } : null) },
      plans: { latestForAccount: async () => null },
      expire: async () => {
        throw new Error('unexpected expire')
      },
      reads: chain,
      newPlanId,
      ...overrides,
    })
    return { issue, newPlanId }
  }

  it('should issue the three-call plan from registry terms and live reads only', async () => {
    const { issue } = issuer()
    const plan = await issue(controller.toLowerCase(), 11155111)
    expect(plan.calls).toHaveLength(3)
    expect(plan.controller).toBe(controller)
    expect(plan.executionAccount).toBe(executionAccount)
    expect(plan.policy.owner).toBe(executionAccount)
    expect(plan.spender).toBe(spender)
    expect(plan.spenderCodeHash).toBe(hashOf(spender))
    expect(plan.tokenCodeHash).toBe(hashOf(token))
    expect(plan.approvedAmount).toBe(100n)
    expect(plan.permit2Nonce).toBe(3n)
    expect(plan.createdAt).toBe(NOW)
    expect(plan.expiresAt).toBe(NOW + 900n)
    expect(plan.minActiveWindow).toBe(3_600n)
    expect(plan.planId).toBe('plan-1')
  })

  it('should issue the reset-first four-call plan when the account already has an ERC-20 allowance', async () => {
    const { issue } = issuer({}, reads({}, 5n))
    const plan = await issue(controller, 11155111)
    expect(plan.calls).toHaveLength(4)
    expect(plan.currentErc20Allowance).toBe(5n)
  })

  it('should refuse unregistered controllers, other chains and retired generations', async () => {
    await expect(issuer().issue(address(42), 11155111)).rejects.toThrow('CONTROLLER_NOT_REGISTERED')
    await expect(issuer().issue(controller, 1)).rejects.toThrow('CHAIN_MISMATCH')
    await expect(
      issuer({ registry: { find: async () => ({ ...entry({ generationId: 'old-gen' }), status: 'ACTIVE' }) } }).issue(
        controller,
        11155111,
      ),
    ).rejects.toThrow('GENERATION_RETIRED')
  })

  it('should refuse a registry entry that no longer verifies on chain', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await expect(issuer({}, reads({ accountController: async () => address(55) })).issue(controller, 11155111)).rejects.toThrow(
      'REGISTRY_ENTRY_UNVERIFIED',
    )
    expect(error).toHaveBeenCalledWith(expect.stringContaining('ACCOUNT_CONTROLLER_MISMATCH'))
    error.mockRestore()
  })

  it('should return the open plan of the account instead of issuing a second one', async () => {
    const open = await issuer().issue(controller, 11155111)
    const { issue, newPlanId } = issuer({ plans: { latestForAccount: async () => record(open, 'SPONSORED') } })
    expect((await issue(controller, 11155111)).planId).toBe(open.planId)
    expect(newPlanId).not.toHaveBeenCalled()
  })

  it('should issue a new plan only after a time-expired open plan is safely expired', async () => {
    const stale = createDirect4337Plan({ ...(await issuer().issue(controller, 11155111)), createdAt: NOW - 2_000n, expiresAt: NOW - 1_000n })
    const pending = issuer({
      plans: { latestForAccount: async () => record(stale, 'UNKNOWN') },
      expire: async () => record(stale, 'UNKNOWN'),
    })
    await expect(pending.issue(controller, 11155111)).rejects.toThrow('PLAN_RECOVERY_PENDING')
    const released = issuer({
      plans: { latestForAccount: async () => record(stale, 'UNKNOWN') },
      expire: async () => record(stale, 'EXPIRED'),
    })
    const fresh = await released.issue(controller, 11155111)
    expect(released.newPlanId).toHaveBeenCalledTimes(1)
    expect(fresh.planHash).not.toBe(stale.planHash)
    expect(fresh.expiresAt).toBe(NOW + 900n)
  })

  it('should refuse to re-issue an already activated policy', async () => {
    const done = await issuer().issue(controller, 11155111)
    await expect(
      issuer({ plans: { latestForAccount: async () => record(done, 'CONFIRMED') } }).issue(controller, 11155111),
    ).rejects.toThrow('POLICY_ALREADY_ACTIVE')
  })

  it('should refuse when the policy expires before the plan window plus the minimum active window', async () => {
    const short = policy({ expiration: Number(NOW) + 900 + 3_600 })
    const { issue } = issuer({ registry: { find: async () => ({ ...entry({ policy: short }), status: 'ACTIVE' }) } }, reads({
      spenderState: async () => ({ policyHash: hashLevel3PolicyStruct(short), activated: false, revoked: false }),
    }))
    await expect(issue(controller, 11155111)).rejects.toThrow('POLICY_EXPIRY_TOO_CLOSE')
  })
})
