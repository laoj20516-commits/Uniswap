import { keccak256, type Address, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { describe, expect, it } from 'vitest'
import {
  resolveDirect4337Settings,
  type Direct4337EnvInput,
  type Direct4337SharedInput,
} from '../src/level3/direct4337Config.js'
import { controlledAccountCodeHash } from '../src/sponsored/accounts.js'
import { ENTRY_POINT_V07 } from '../src/sponsored/plan.js'

const signerKey: Hex = `0x${'22'.repeat(32)}`
const signer = privateKeyToAccount(signerKey).address
const address = (n: number): Address => `0x${n.toString(16).padStart(40, '0')}`
const pin = keccak256('0x6000')
const token = address(6)
const paymaster = address(3)

function file(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    network: 'anvil-sepolia-fork',
    chainId: 11155111,
    generation: {
      id: 'l3-gen-1',
      entryPoint: ENTRY_POINT_V07,
      factory: address(1),
      implementation: address(2),
      paymaster,
      paymasterSigner: signer,
      permit2: address(4),
      policyFactory: address(5),
      entryPointCodeHash: pin,
      implementationCodeHash: pin,
      paymasterCodeHash: pin,
      permit2CodeHash: pin,
      policyFactoryCodeHash: pin,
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
    tokens: [{ address: token, runtimeCodeHash: pin, category: 'RESET_FIRST', reviewedAt: '2026-10-19' }],
    issuance: { planTtlSeconds: 900, minActiveWindowSeconds: 3_600, confirmations: 2 },
    ...overrides,
  }
}

const env: Direct4337EnvInput = {
  enabled: true,
  configPath: 'config/level3.json',
  dailyBudgetWei: 10n ** 17n,
  maxFeeWei: 50n * 10n ** 9n,
}

const shared: Direct4337SharedInput = {
  chainId: 11155111,
  allowedTokens: [token],
  bundlerUrl: 'http://127.0.0.1:4337',
  paymaster,
  paymasterSignerKey: signerKey,
  paymasterValiditySeconds: 600,
  paymasterVerificationGasLimit: 60_000n,
  minPaymasterStakeWei: 10n ** 17n,
  globalDailyWei: 10n ** 18n,
  maxOpCostWei: 10n ** 16n,
  maxOpGas: 2_500_000n,
  maxPreVerificationGas: 200_000n,
  maxPriorityFeeWei: 3_000_000_000n,
}

const read = (value: unknown) => () => JSON.stringify(value)

function problems(result: ReturnType<typeof resolveDirect4337Settings>): readonly string[] {
  return result.enabled ? [] : result.problems
}

describe('resolveDirect4337Settings', () => {
  it('should be disabled by default without reading any file', () => {
    let reads = 0
    const result = resolveDirect4337Settings(
      { enabled: false, configPath: undefined, dailyBudgetWei: undefined, maxFeeWei: undefined },
      () => {
        reads += 1
        return ''
      },
      shared,
    )
    expect(result).toEqual({ enabled: false, problems: ['DISABLED'] })
    expect(reads).toBe(0)
  })

  it('should resolve the shared paymaster, binding, budgets and sponsor limits when everything matches', () => {
    const result = resolveDirect4337Settings(env, read(file()), shared)
    expect(result.enabled).toBe(true)
    if (!result.enabled) return
    const { settings } = result
    expect(settings.binding).toEqual({
      chainId: 11155111,
      entryPoint: ENTRY_POINT_V07,
      factory: address(1),
      implementation: address(2),
      codeHash: controlledAccountCodeHash(address(2)),
      paymaster,
      paymasterSigner: signer,
      permit2: address(4),
    })
    expect(settings.budget).toEqual({ level3DailyWei: 10n ** 17n, sharedGlobalDailyWei: 10n ** 18n })
    expect(settings.policyTemplate.mode).toBe('STANDING')
    expect(settings.policyTemplate.lifetimeBudget).toBe(100n)
    expect(settings.tokens).toEqual([
      { address: token, runtimeCodeHash: pin, category: 'RESET_FIRST', reviewedAt: '2026-10-19', chainId: 11155111 },
    ])
    expect(settings.sponsor).toEqual({
      maxCostWei: 10n ** 16n,
      maxGas: 2_500_000n,
      maxPreVerificationGas: 200_000n,
      maxPriorityFeeWei: 3_000_000_000n,
      maxFeeWei: 50n * 10n ** 9n,
      verificationGas: 60_000n,
      validitySeconds: 600n,
    })
    expect(settings.issuance).toEqual({ planTtlSeconds: 900n, minActiveWindowSeconds: 3_600n, confirmations: 2n })
  })

  it('should fail closed with explicit codes for unreadable, non-JSON and off-schema files', () => {
    expect(problems(resolveDirect4337Settings({ ...env, configPath: undefined }, read(file()), shared))).toEqual([
      'CONFIG_PATH_REQUIRED',
    ])
    expect(
      problems(
        resolveDirect4337Settings(env, () => {
          throw new Error('ENOENT')
        }, shared),
      ),
    ).toEqual(['CONFIG_UNREADABLE'])
    expect(problems(resolveDirect4337Settings(env, () => '{', shared))).toEqual(['CONFIG_INVALID_JSON'])
    expect(problems(resolveDirect4337Settings(env, read(file({ extra: true })), shared))).toContain('CONFIG_SCHEMA:')
    expect(
      problems(
        resolveDirect4337Settings(
          env,
          read(file({ generation: { ...file().generation, permit2CodeHash: `0x${'00'.repeat(32)}` } })),
          shared,
        ),
      ),
    ).toEqual(['CONFIG_SCHEMA:generation.permit2CodeHash'])
  })

  it('should refuse a paymaster, signer, chain or EntryPoint that differs from the shared Level 2 setup', () => {
    expect(problems(resolveDirect4337Settings(env, read(file()), { ...shared, paymaster: address(33) }))).toContain(
      'SHARED_PAYMASTER_MISMATCH',
    )
    expect(problems(resolveDirect4337Settings(env, read(file()), { ...shared, paymaster: undefined }))).toContain(
      'SHARED_PAYMASTER_REQUIRED',
    )
    expect(
      problems(resolveDirect4337Settings(env, read(file()), { ...shared, paymasterSignerKey: `0x${'33'.repeat(32)}` })),
    ).toContain('PAYMASTER_SIGNER_MISMATCH')
    expect(problems(resolveDirect4337Settings(env, read(file()), { ...shared, chainId: 1 }))).toContain('CHAIN_MISMATCH')
    expect(
      problems(
        resolveDirect4337Settings(env, read(file({ generation: { ...file().generation, entryPoint: address(44) } })), shared),
      ),
    ).toContain('ENTRYPOINT_NOT_V07')
  })

  it('should require the shared GLOBAL budget and keep the Level 3 cap within it', () => {
    expect(problems(resolveDirect4337Settings(env, read(file()), { ...shared, globalDailyWei: undefined }))).toContain(
      'SHARED_GLOBAL_BUDGET_REQUIRED',
    )
    expect(
      problems(resolveDirect4337Settings({ ...env, dailyBudgetWei: 10n ** 18n + 1n }, read(file()), shared)),
    ).toContain('LEVEL3_BUDGET_EXCEEDS_SHARED_GLOBAL')
    expect(problems(resolveDirect4337Settings({ ...env, dailyBudgetWei: undefined }, read(file()), shared))).toContain(
      'LEVEL3_DAILY_BUDGET_REQUIRED',
    )
    expect(problems(resolveDirect4337Settings({ ...env, maxFeeWei: undefined }, read(file()), shared))).toContain(
      'LEVEL3_MAX_FEE_REQUIRED',
    )
  })

  it('should refuse tokens outside the SyncNode TOKENS list, duplicates and an unlisted policy token', () => {
    expect(problems(resolveDirect4337Settings(env, read(file()), { ...shared, allowedTokens: [address(77)] }))).toContain(
      'TOKEN_NOT_IN_SYNCNODE_TOKENS',
    )
    const listed = file().tokens[0]
    expect(problems(resolveDirect4337Settings(env, read(file({ tokens: [listed, listed] })), shared))).toContain(
      'TOKEN_DUPLICATE',
    )
    expect(
      problems(
        resolveDirect4337Settings(
          env,
          read(file({ policyTemplate: { ...file().policyTemplate, token: address(78) } })),
          shared,
        ),
      ),
    ).toContain('POLICY_TOKEN_NOT_ALLOWLISTED')
  })

  it('should refuse inconsistent policy bounds and lifetimes', () => {
    expect(
      problems(
        resolveDirect4337Settings(
          env,
          read(file({ policyTemplate: { ...file().policyTemplate, maxPerOperation: '60' } })),
          shared,
        ),
      ),
    ).toContain('POLICY_BOUNDS_INVALID')
    expect(
      problems(
        resolveDirect4337Settings(
          env,
          read(file({ policyTemplate: { ...file().policyTemplate, lifetimeBudget: (1n << 160n).toString() } })),
          shared,
        ),
      ),
    ).toContain('POLICY_BOUNDS_INVALID')
    expect(
      problems(
        resolveDirect4337Settings(
          env,
          read(file({ policyTemplate: { ...file().policyTemplate, policyTtlSeconds: 4_500 } })),
          shared,
        ),
      ),
    ).toContain('POLICY_TTL_TOO_SHORT')
    expect(
      problems(
        resolveDirect4337Settings(
          env,
          read(file({ issuance: { planTtlSeconds: 300, minActiveWindowSeconds: 3_600, confirmations: 2 } })),
          shared,
        ),
      ),
    ).toContain('PLAN_TTL_SHORTER_THAN_PAYMASTER_VALIDITY')
  })
})
