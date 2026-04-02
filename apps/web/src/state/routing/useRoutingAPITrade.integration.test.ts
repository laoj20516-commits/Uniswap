/**
 * 集成测试：对本地后端发起真实 quote 请求，验证返回数据完整正确。
 * 数据流：useRoutingAPITrade -> slice getQuote -> POST ${REACT_APP_UNISWAP_GATEWAY_DNS}/quote -> backend POST /api/quote -> generateQuote -> URAQuoteResponse。
 *
 * **默认跳过**：仅当 Gateway 指向本机 4000 且显式设置 `RUN_ROUTING_INTEGRATION=1` 时才执行，避免未起后端时 `yarn test …integration…` 误报 INVALID。
 * 正确跑法：先启动后端，再执行 `yarn test:routing:integration`（脚本已带 `RUN_ROUTING_INTEGRATION=1`）。
 *
 * 若仍报 state=INVALID，可用 curl 探活：curl -X POST http://localhost:4000/api/quote -H "Content-Type: application/json" -d "{\"tokenInChainId\":1,\"tokenIn\":\"0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48\",\"tokenOutChainId\":1,\"tokenOut\":\"0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2\",\"amount\":\"10000\",\"type\":\"EXACT_INPUT\",\"intent\":\"quote\",\"configs\":[{\"routingType\":\"CLASSIC\"}]}"
 */
import { configureStore } from '@reduxjs/toolkit'
import { renderHook, waitFor } from '@testing-library/react'
import { CurrencyAmount, TradeType } from '@uniswap/sdk-core'
import useIsWindowVisible from 'hooks/useIsWindowVisible'
import React, { PropsWithChildren } from 'react'
import { Provider } from 'react-redux'
import { routingApi } from 'state/routing/slice'
import { RouterPreference, TradeState } from 'state/routing/types'
import { useRoutingAPITrade } from 'state/routing/useRoutingAPITrade'
import { useRouterPreference } from 'state/user/hooks'
import { ETH_MAINNET } from 'test-utils/constants'
import { mocked } from 'test-utils/mocked'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { getUniswapGatewayDnsUrl, isRoutingIntegration } from 'utilities/src/environment/gateway'
import { disableNetConnect, restore as restoreNetConnect } from 'nock'

/** 与 `isRoutingIntegration()` 同时为真时才跑真实请求（由 `yarn test:routing:integration` 注入）。 */
function shouldRunRoutingIntegration(): boolean {
  return isRoutingIntegration() && process.env.RUN_ROUTING_INTEGRATION === '1'
}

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

jest.mock('hooks/useIsWindowVisible')
jest.mock('state/user/hooks')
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

// 集成测试里真实请求会触发 logSwapQuoteFetch -> logger.info，必须在 beforeEach 里 mock，早于测试体执行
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
  if (shouldRunRoutingIntegration()) {
    restoreNetConnect()
    consoleInfoSpy = jest.spyOn(console, 'info').mockImplementation(() => {})
    consoleLogSpy = jest.spyOn(console, 'log').mockImplementation(() => {})
    consoleDebugSpy = jest.spyOn(console, 'debug').mockImplementation(() => {})
  }
})

afterEach(() => {
  if (shouldRunRoutingIntegration()) {
    disableNetConnect()
    consoleInfoSpy?.mockRestore()
    consoleLogSpy?.mockRestore()
    consoleDebugSpy?.mockRestore()
  }
})

const describeIntegration = shouldRunRoutingIntegration() ? describe : describe.skip
describeIntegration('useRoutingAPITrade (integration)', () => {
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

      const { result } = renderHook(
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

      if (state === TradeState.VALID) {
        expect(trade).toBeDefined()
        expect(trade).toHaveProperty('inputAmount')
        expect(trade).toHaveProperty('outputAmount')
        expect(trade?.inputAmount.currency.symbol).toBe('USDC')
        expect(trade?.outputAmount.currency.symbol).toBe('ETH')
      }
      // state === NO_ROUTE_FOUND 时表示后端正常返回但无可用路由，也视为通过
    },
    30000,
  )
})
