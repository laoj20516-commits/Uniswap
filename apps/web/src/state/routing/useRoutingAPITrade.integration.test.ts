/**
 * 集成测试：对本地后端发起真实 quote 请求，验证返回数据完整正确。
 * 数据流：useRoutingAPITrade -> slice getQuote -> POST ${REACT_APP_UNISWAP_GATEWAY_DNS}/quote -> backend POST /api/quote -> generateQuote -> URAQuoteResponse。
 *
 * **不包含在默认 `yarn test`（craco）中**：见 `craco.config.cjs` `testPathIgnorePatterns` 与本目录 `jest.config.routing-integration.cjs`。
 * 本地：`yarn test:routing:integration`（须先起 backend，且 Gateway 与 `.env.defaults` 一致，如 `http://127.0.0.1:4000/api`）。
 * CI：`.github/workflows/web-routing-integration.yml`（起 backend 后跑同上脚本）。
 *
 * 若仍报 state=INVALID，可用 curl 探活：curl -X POST http://localhost:4000/api/quote -H "Content-Type: application/json" -d "{\"tokenInChainId\":1,\"tokenIn\":\"0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48\",\"tokenOutChainId\":1,\"tokenOut\":\"0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2\",\"amount\":\"10000\",\"type\":\"EXACT_INPUT\",\"intent\":\"quote\",\"configs\":[{\"routingType\":\"CLASSIC\"}]}"
 */
import { configureStore } from '@reduxjs/toolkit'
import { renderHook as renderHookBase, waitFor } from '@testing-library/react'
import { CurrencyAmount, TradeType } from '@uniswap/sdk-core'
import useIsWindowVisible from 'hooks/useIsWindowVisible'
import React, { PropsWithChildren } from 'react'
import { Provider } from 'react-redux'
import { routingApi } from 'state/routing/slice'
import { RouterPreference, TradeState } from 'state/routing/types'
import { useRoutingAPITrade } from 'state/routing/useRoutingAPITrade'
import { useRouterPreference } from 'state/user/hooks'
import { ETH_MAINNET } from 'test-utils/constants'
import { flushProviderAsyncState } from 'test-utils/flushProviderAsyncState'
import { mocked } from 'test-utils/mocked'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { getUniswapGatewayDnsUrl } from 'utilities/src/environment/gateway'
import { disableNetConnect, restore as restoreNetConnect } from 'nock'

// 覆盖 setupTests 的默认 mock：本文件必须使用真实 routing slice 发起网络请求。
jest.mock('state/routing/slice', () => jest.requireActual('state/routing/slice'))

const USDCAmount = CurrencyAmount.fromRawAmount(USDC_MAINNET, '10000')
const GATEWAY_BASE = getUniswapGatewayDnsUrl()

function createRoutingStore() {
  return configureStore({
    reducer: { [routingApi.reducerPath]: routingApi.reducer },
    middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(routingApi.middleware),
  })
}

async function renderHookWithFlush<Result, Props>(
  hook: (initialProps: Props) => Result,
  options?: Parameters<typeof renderHookBase<Result, Props>>[1],
) {
  const result = renderHookBase(hook, options)
  await flushProviderAsyncState()
  return result
}

jest.mock('hooks/useIsWindowVisible', () => ({
  __esModule: true,
  default: jest.fn(),
}))
jest.mock('state/user/hooks', () => ({
  ...jest.requireActual<typeof import('state/user/hooks')>('state/user/hooks'),
  useRouterPreference: jest.fn(),
}))
jest.mock('uniswap/src/features/gating/hooks', () => ({
  useFeatureFlag: () => false,
  useExperimentValue: () => undefined,
}))
jest.mock('uniswap/src/features/smartWallet/mismatch/hooks', () => ({
  useIsMismatchAccountQuery: () => ({ data: false, isLoading: false, isError: false }),
}))
jest.mock('hooks/useIsUniswapXSupportedChain', () => ({
  useIsUniswapXSupportedChain: () => true,
}))
jest.mock('uniswap/src/features/transactions/swap/utils/protocols', () => ({
  useUniswapXPriorityOrderFlag: () => false,
}))

// 集成测试里真实请求会触发 logSwapQuoteFetch -> getLogger().info，必须在 beforeEach 里 mock，早于测试体执行
jest.mock('uniswap/src/features/transactions/swap/analytics', () => {
  const actual = jest.requireActual('uniswap/src/features/transactions/swap/analytics')
  return {
    ...actual,
    logSwapQuoteFetch: jest.fn(),
  }
})

let consoleInfoSpy: jest.SpyInstance | undefined
let consoleLogSpy: jest.SpyInstance | undefined
let consoleDebugSpy: jest.SpyInstance | undefined
beforeEach(() => {
  mocked(useIsWindowVisible).mockReturnValue(true)
  mocked(useRouterPreference).mockReturnValue([RouterPreference.API, () => undefined])
  restoreNetConnect()
  consoleInfoSpy = jest.spyOn(console, 'info').mockImplementation(() => {})
  consoleLogSpy = jest.spyOn(console, 'log').mockImplementation(() => {})
  consoleDebugSpy = jest.spyOn(console, 'debug').mockImplementation(() => {})
})

afterEach(() => {
  disableNetConnect()
  consoleInfoSpy?.mockRestore()
  consoleLogSpy?.mockRestore()
  consoleDebugSpy?.mockRestore()
})

describe('useRoutingAPITrade (integration)', () => {
  it(
    'sends a real ConnectRPC request to local backend',
    async () => {
      const message = encodeURIComponent(JSON.stringify({ chainId: '1' }))
      const url = `${GATEWAY_BASE}/v2/uniswap.explore.v1.ExploreStatsService/ProtocolStats?message=${message}`
      const resp = await fetch(url, { method: 'GET' })
      expect(resp.ok).toBe(true)
      const data = (await resp.json()) as { chainId?: string; chainName?: string }
      expect(data.chainId).toBe('1')
      expect(data.chainName).toBeDefined()
    },
    30000,
  )

  it(
    'requests backend and receives valid response when backend is running',
    async () => {
      const store = createRoutingStore()
      const wrapper = ({ children }: PropsWithChildren) =>
        React.createElement(Provider, { store, children })

      const { result } = await renderHookWithFlush(
        () =>
          useRoutingAPITrade(
            false,
            TradeType.EXACT_INPUT,
            USDCAmount,
            ETH_MAINNET,
            RouterPreference.API,
          ),
        { wrapper },
      )

      await waitFor(
        () => {
          const { state } = result.current
          expect([TradeState.VALID, TradeState.NO_ROUTE_FOUND]).toContain(state)
        },
        { timeout: 25000, interval: 400 },
      )

      const { state, trade } = result.current
      if (state === TradeState.INVALID) {
        const apiState = store.getState()[routingApi.reducerPath] as {
          queries?: Record<string, { status?: string; error?: unknown; data?: unknown }>
        }
        const queries = apiState?.queries ?? {}
        const withError = Object.entries(queries).find(([, v]) => v?.error != null)
        const errMsg = withError
          ? JSON.stringify(withError[1]?.error, null, 2)
          : '（无 error 字段，可能请求未发出或超时）'
        throw new Error(
          `后端应返回有效数据，当前 state=INVALID。RTK Query getQuote error: ${errMsg}. 请确认后端在 http://localhost:4000 且 POST /api/quote 返回 200 + URAQuoteResponse。`,
        )
      }

      if (state === TradeState.NO_ROUTE_FOUND) {
        return
      }

      expect(state).toBe(TradeState.VALID)
      expect(trade).toBeDefined()
      expect(trade).toHaveProperty('inputAmount')
      expect(trade).toHaveProperty('outputAmount')
      expect(trade?.inputAmount.currency.symbol).toBe('USDC')
      expect(trade?.outputAmount.currency.symbol).toBe('ETH')
    },
    30000,
  )
})

