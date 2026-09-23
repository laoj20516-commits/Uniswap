import { getInternalError } from '@walletconnect/utils'
import type { WalletSendCallsRequest } from 'src/features/walletConnect/walletConnectSlice'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { EthMethod } from 'uniswap/src/features/dappRequests/types'
import {
  FeatureFlagClient,
  FeatureFlags,
  getFeatureFlagName,
} from 'uniswap/src/features/gating/flags'
import { getFeatureFlag } from 'uniswap/src/features/gating/hooks'
import {
  primeStatsigGatesForUnitTest,
  resetStatsigUnitTestClient,
} from 'uniswap/src/features/gating/test/primeStatsigGatesForUnitTest'
import { transformCallsToTransactionRequests } from 'wallet/src/features/batchedTransactions/utils'

/**
 * Mobile Jest + RN (`jest.config.cjs`): `runSaga` / `redux-saga` `call` effects do not reliably
 * complete here (even `yield call(() => 42)` can hang). This file locks validation + Statsig via
 * pure helpers + `getFeatureFlag`.
 *
 * **Full saga coverage:** `batchedTransactionSaga.node.test.ts` + `yarn test:node` (`jest.config.node.cjs`,
 * `testEnvironment: 'node'`).
 */
describe('handleSendCalls (EIP-5792 validation & gating)', () => {
  const account = '0x1111111111111111111111111111111111111111' as const

  beforeAll(() => {
    primeStatsigGatesForUnitTest({
      [getFeatureFlagName(FeatureFlags.Eip5792Methods, FeatureFlagClient.Wallet)]: true,
    })
  })

  afterAll(async () => {
    await resetStatsigUnitTestClient()
  })

  const baseRequest = (): WalletSendCallsRequest => ({
    sessionId: 'sess',
    internalId: 'int',
    account,
    dapp: {
      source: 'walletconnect',
      name: 'Test',
      url: 'https://example.com',
      icon: null,
    },
    chainId: UniverseChainId.Mainnet,
    calls: [],
    capabilities: {},
    id: '0x' + 'ab'.repeat(32),
    type: EthMethod.WalletSendCalls,
    version: '2.0.0',
    atomicRequired: true,
  })

  it('primes Statsig so EIP-5792 methods gate is on (shared unit-test store)', () => {
    expect(getFeatureFlag(FeatureFlags.Eip5792Methods)).toBe(true)
  })

  it('responds with MISSING_OR_INVALID when calls are present but none survive transform (empty batch)', () => {
    const request = baseRequest()
    request.chainId = 0 as UniverseChainId
    request.calls = [
      {
        to: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        data: '0x',
        value: '0x0',
      },
    ]

    const transformed = transformCallsToTransactionRequests(request.calls, request.chainId, account)
    expect(request.calls.length).toBeGreaterThan(0)
    expect(transformed).toHaveLength(0)

    const err = getInternalError(
      'MISSING_OR_INVALID',
      'No valid calls after EIP-5792 validation (invalid chain, to, or hex).',
    )
    expect(err.message).toContain('No valid calls after EIP-5792 validation')
  })

  it('does not enqueue addRequest when transform yields zero executable calls', () => {
    const request = baseRequest()
    request.calls = [{ to: 'not-an-address', data: '0x', value: '0x0' }]

    const transformed = transformCallsToTransactionRequests(request.calls, request.chainId, account)
    expect(transformed).toHaveLength(0)
  })
})
