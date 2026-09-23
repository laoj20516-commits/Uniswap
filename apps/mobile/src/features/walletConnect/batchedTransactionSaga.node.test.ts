import type { AnyAction, Middleware } from '@reduxjs/toolkit'
import { configureStore } from '@reduxjs/toolkit'
import createSagaMiddleware, { runSaga } from 'redux-saga'
import { call } from 'redux-saga/effects'
import { handleSendCalls } from 'src/features/walletConnect/batchedTransactionSaga'
import { assignWalletKitForTests } from 'src/features/walletConnect/walletConnectClient'
import {
  addRequest,
  type WalletSendCallsRequest,
} from 'src/features/walletConnect/walletConnectSlice'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { EthMethod } from 'uniswap/src/features/dappRequests/types'
import {
  FeatureFlagClient,
  FeatureFlags,
  getFeatureFlagName,
} from 'uniswap/src/features/gating/flags'
import {
  primeStatsigGatesForUnitTest,
  resetStatsigUnitTestClient,
} from 'uniswap/src/features/gating/test/primeStatsigGatesForUnitTest'

/**
 * Full redux-saga run under **`testEnvironment: 'node'`** (`yarn test:node`, `jest.config.node.cjs`).
 * Complements `batchedTransactionSaga.test.ts` (RN Jest: pure rules + Statsig only).
 */
describe('handleSendCalls (Node / full saga)', () => {
  const topic = 'test-topic'
  const requestId = 9001

  const respondSessionCalls: {
    topic: string
    response: {
      id: number
      jsonrpc: string
      error?: { code: number; message: string }
      result?: unknown
    }
  }[] = []

  const dispatched: AnyAction[] = []
  const captureMiddleware: Middleware = () => (next) => (action) => {
    dispatched.push(action as AnyAction)
    return next(action)
  }

  const sagaMiddleware = createSagaMiddleware()
  configureStore({
    reducer: () => ({}),
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({ serializableCheck: false }).concat(captureMiddleware, sagaMiddleware),
  })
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
    account: '0x1111111111111111111111111111111111111111',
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

  beforeEach(() => {
    dispatched.length = 0
    respondSessionCalls.length = 0
    assignWalletKitForTests({
      respondSessionRequest: async (payload) => {
        await new Promise((resolve) => setTimeout(resolve, 0))
        respondSessionCalls.push({
          topic: payload.topic,
          response: payload.response as {
            id: number
            jsonrpc: string
            error?: { code: number; message: string }
            result?: unknown
          },
        })
      },
    })
  })

  it('sanity: runSaga completes yield call(() => number)', async () => {
    function* mini(): Generator {
      const n: unknown = yield call(() => 42)
      expect(n).toBe(42)
    }
    await runSaga({ dispatch: () => undefined, getState: () => ({}) }, mini).toPromise()
  })

  async function runHandleSendCalls(request: WalletSendCallsRequest): Promise<void> {
    const task = sagaMiddleware.run(handleSendCalls, topic, requestId, request)
    await task.toPromise()
  }

  it('runs handleSendCalls to WalletConnect error when transform yields zero executable calls', async () => {
    const request = baseRequest()
    request.chainId = 0 as UniverseChainId
    request.calls = [
      {
        to: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        data: '0x',
        value: '0x0',
      },
    ]

    await runHandleSendCalls(request)

    expect(dispatched).toHaveLength(0)
    expect(respondSessionCalls).toHaveLength(1)
    const payload = respondSessionCalls[0]
    expect(payload?.topic).toBe(topic)
    expect(payload?.response.id).toBe(requestId)
    expect(payload?.response.jsonrpc).toBe('2.0')
    expect(payload?.response.error?.message).toContain('No valid calls after EIP-5792 validation')
    expect(payload?.response.result).toBeUndefined()
  })

  it('does not put addRequest when transform yields zero executable calls', async () => {
    const request = baseRequest()
    request.calls = [{ to: 'not-an-address', data: '0x', value: '0x0' }]

    await runHandleSendCalls(request)

    expect(dispatched.some((a) => a.type === addRequest.type)).toBe(false)
  })
})
