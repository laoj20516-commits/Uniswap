// @ts-nocheck

import { JsonRpcProvider } from '@ethersproject/providers'
import { describe, expect, it, afterEach, beforeEach } from '@jest/globals'
import {
  clearRpcProviderOverride,
  destroyAllRpcProviders,
  getCachedRpcProviderCountForTests,
  getOrCreateCachedJsonRpcProvider,
  setRpcProviderOverride,
} from '../../../utils/rpc.js'
import {
  resetAnvilE2eLocalRpcGateForTests,
  withAnvilE2eLocalRpcGate,
} from '../../../utils/anvilE2eLocalRpcGate.js'
import { BigNumber } from '@ethersproject/bignumber'
import {
  coerceToEthersBigNumber,
  createTimeoutPromise,
  getEffectiveApprovalRpcFailoverMaxAttempts,
  getRpcReadAttempts,
  readWithRpcFallback,
} from './approvalOnChainReads.js'

describe('approvalOnChainReads', () => {
  it('should coerce bigint/string allowance fields so .gte/.gt never throw', () => {
    const fromBigint = coerceToEthersBigNumber(1_700_000_000n)
    expect(BigNumber.isBigNumber(fromBigint)).toBe(true)
    expect(fromBigint.gt(1_600_000_000)).toBe(true)

    const fromString = coerceToEthersBigNumber('42')
    expect(fromString.gte(40)).toBe(true)

    const passthrough = coerceToEthersBigNumber(BigNumber.from(7))
    expect(passthrough.eq(7)).toBe(true)
  })

  const originalFailoverMax = process.env.APPROVAL_RPC_FAILOVER_MAX_ATTEMPTS
  const originalAnvilFork = process.env.REACT_APP_LOCAL_ANVIL_FORK
  const originalLocalRpc = process.env.RPC_LOCAL_NODE_URL
  const originalLocalExclusive = process.env.RPC_LOCAL_NODE_EXCLUSIVE

  beforeEach(() => {
    // Force failover URL path (not local-cached / override) for provider reuse tests.
    delete process.env.REACT_APP_LOCAL_ANVIL_FORK
    delete process.env.RPC_LOCAL_NODE_URL
    delete process.env.RPC_LOCAL_NODE_EXCLUSIVE
    destroyAllRpcProviders()
  })

  afterEach(() => {
    clearRpcProviderOverride()
    destroyAllRpcProviders()
    if (originalFailoverMax === undefined) {
      delete process.env.APPROVAL_RPC_FAILOVER_MAX_ATTEMPTS
    } else {
      process.env.APPROVAL_RPC_FAILOVER_MAX_ATTEMPTS = originalFailoverMax
    }
    if (originalAnvilFork === undefined) {
      delete process.env.REACT_APP_LOCAL_ANVIL_FORK
    } else {
      process.env.REACT_APP_LOCAL_ANVIL_FORK = originalAnvilFork
    }
    if (originalLocalRpc === undefined) {
      delete process.env.RPC_LOCAL_NODE_URL
    } else {
      process.env.RPC_LOCAL_NODE_URL = originalLocalRpc
    }
    if (originalLocalExclusive === undefined) {
      delete process.env.RPC_LOCAL_NODE_EXCLUSIVE
    } else {
      process.env.RPC_LOCAL_NODE_EXCLUSIVE = originalLocalExclusive
    }
  })

  it('should prefer injected RPC provider override for on-chain reads', () => {
    const mockProvider = { _isMock: true } as JsonRpcProvider
    setRpcProviderOverride(42161, mockProvider)

    const attempts = getRpcReadAttempts(42161)

    expect(attempts).toHaveLength(1)
    expect(attempts[0]?.label).toBe('override')
    expect(attempts[0]?.getProvider()).toBe(mockProvider)
  })

  it('getEffectiveApprovalRpcFailoverMaxAttempts mirrors routing-api cap semantics', () => {
    delete process.env.APPROVAL_RPC_FAILOVER_MAX_ATTEMPTS
    expect(getEffectiveApprovalRpcFailoverMaxAttempts(1)).toBe(1)
    expect(getEffectiveApprovalRpcFailoverMaxAttempts(5)).toBe(3)

    process.env.APPROVAL_RPC_FAILOVER_MAX_ATTEMPTS = '2'
    expect(getEffectiveApprovalRpcFailoverMaxAttempts(10)).toBe(2)
  })

  it('should not create failover providers until an attempt runs (lazy Socket MaxListeners fix)', () => {
    const attempts = getRpcReadAttempts(1)
    expect(attempts.length).toBeGreaterThan(0)
    expect(attempts[0]?.rpcUrl).toBeDefined()
    expect(getCachedRpcProviderCountForTests()).toBe(0)

    const firstProvider = attempts[0]!.getProvider()
    expect(getCachedRpcProviderCountForTests()).toBe(1)
    expect(attempts[0]!.getProvider()).toBe(firstProvider)
  })

  it('should reuse shared cached providers across getProvider calls (no ephemeral churn)', () => {
    const first = getRpcReadAttempts(1)
    expect(first.length).toBeGreaterThan(0)
    const p1 = first[0]!.getProvider()
    const countAfterFirst = getCachedRpcProviderCountForTests()
    expect(countAfterFirst).toBeGreaterThan(0)

    const second = getRpcReadAttempts(1)
    expect(second[0]!.getProvider()).toBe(p1)
    expect(getCachedRpcProviderCountForTests()).toBe(countAfterFirst)
  })

  it('should share the default cache entry with quote for the same RPC URL (MaxListeners)', () => {
    const attempts = getRpcReadAttempts(1)
    expect(attempts[0]?.rpcUrl).toBeDefined()
    const approvalProvider = attempts[0]!.getProvider()
    const quoteProvider = getOrCreateCachedJsonRpcProvider(1, attempts[0]!.rpcUrl!)
    expect(approvalProvider).toBe(quoteProvider)
    expect(getCachedRpcProviderCountForTests()).toBe(1)
  })

  it('readWithRpcFallback should destroy failed URL from cache then succeed on fallback', async () => {
    process.env.APPROVAL_RPC_FAILOVER_MAX_ATTEMPTS = '3'
    // Use a chain that has multiple ordered URLs in rpcConfig; if only one, skip soft.
    const attempts = getRpcReadAttempts(1)
    if (attempts.length < 2) {
      // Still assert destroy-on-fail for single URL: cache drops then recreates.
      const only = attempts[0]
      expect(only?.rpcUrl).toBeDefined()
      await expect(
        readWithRpcFallback(
          1,
          50,
          async () => {
            throw new Error('simulated transport failure')
          },
          'approval-cache-destroy-single',
          'approval cache destroy timeout',
        ),
      ).resolves.toBeNull()
      expect(getCachedRpcProviderCountForTests()).toBe(0)
      return
    }

    let call = 0
    const seen: unknown[] = []
    const result = await readWithRpcFallback(
      1,
      200,
      async (provider) => {
        seen.push(provider)
        call += 1
        if (call === 1) {
          throw new Error('simulated primary RPC failure')
        }
        return 'ok'
      },
      'approval-cache-destroy-failover',
      'approval cache destroy timeout',
    )
    expect(result).toBe('ok')
    expect(seen).toHaveLength(2)
    expect(seen[0]).not.toBe(seen[1])
  })

  it('should reuse cached local provider when REACT_APP_LOCAL_ANVIL_FORK is true', () => {
    process.env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    process.env.RPC_LOCAL_NODE_URL = 'http://127.0.0.1:8545'

    const attempts = getRpcReadAttempts(1)

    expect(attempts).toHaveLength(1)
    expect(attempts[0]?.label).toBe('local-cached')
    expect(attempts[0]?.getProvider()).toBeDefined()
  })

  it('createTimeoutPromise rejects without becoming unhandled when nobody races yet', async () => {
    const unhandled: unknown[] = []
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason)
    }
    process.on('unhandledRejection', onUnhandled)
    try {
      const { promise, cleanup } = createTimeoutPromise(20, 'test timeout')
      await new Promise((resolve) => setTimeout(resolve, 50))
      await expect(promise).rejects.toThrow('test timeout')
      cleanup()
      // Allow microtasks from other listeners to flush
      await new Promise((resolve) => setImmediate(resolve))
      expect(unhandled).toHaveLength(0)
    } finally {
      process.off('unhandledRejection', onUnhandled)
    }
  })

  it('readWithRpcFallback starts timeout only after Anvil gate is free', async () => {
    process.env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    process.env.RPC_LOCAL_NODE_EXCLUSIVE = '1'
    resetAnvilE2eLocalRpcGateForTests()

    const holdMs = 80
    const timeoutMs = 40
    let opStartedAt = 0
    const gateHold = withAnvilE2eLocalRpcGate(
      () => new Promise<void>((resolve) => setTimeout(resolve, holdMs)),
    )

    const readPromise = readWithRpcFallback(
      1,
      timeoutMs,
      async () => {
        opStartedAt = Date.now()
        return 'ok'
      },
      'readWithRpcFallback-gate-test',
      'gate test timeout',
    )

    await gateHold
    const result = await readPromise
    expect(result).toBe('ok')
    expect(opStartedAt).toBeGreaterThan(0)

    delete process.env.RPC_LOCAL_NODE_EXCLUSIVE
    resetAnvilE2eLocalRpcGateForTests()
  })
})
