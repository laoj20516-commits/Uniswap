import { configureStore } from '@reduxjs/toolkit'
import { renderHook, waitFor } from '@testing-library/react'
import { Currency, CurrencyAmount, TradeType } from '@uniswap/sdk-core'
import type { PropsWithChildren } from 'react'
import React from 'react'
import { Provider } from 'react-redux'
import {
  GetQuoteArgs,
  INTERNAL_ROUTER_PREFERENCE_PRICE,
  RouterPreference,
  TradeState,
  URAQuoteType,
} from 'state/routing/types'
import { routingApi } from 'state/routing/slice'
import { useRoutingAPITrade } from 'state/routing/useRoutingAPITrade'
import { currencyAddressForSwapQuote } from 'state/routing/utils'
import { useRouterPreference } from 'state/user/hooks'
import { popupRegistry } from 'components/Popups/registry'
import { ETH_MAINNET } from 'test-utils/constants'
import { flushProviderAsyncState } from 'test-utils/flushProviderAsyncState'
import { mocked } from 'test-utils/mocked'
import { DAI_ARBITRUM_ONE, USDC_ARBITRUM, USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { FeatureFlagClient, FeatureFlags, getFeatureFlagName } from 'uniswap/src/features/gating/flags'
import { StatsigTestProvider } from 'uniswap/src/features/gating/StatsigTestProvider'
import { useIsMismatchAccountQuery } from 'uniswap/src/features/smartWallet/mismatch/hooks'

const USDCAmount = CurrencyAmount.fromRawAmount(USDC_MAINNET, '10000')

const NO_ROUTE_RESPONSE_BODY = JSON.stringify({
  errorCode: 'NO_ROUTE',
  detail: 'No quotes available',
})
const BRIDGE_UNAVAILABLE_RESPONSE_BODY = JSON.stringify({
  errorCode: 'BridgeQuoteUnavailable',
  detail: 'Failed to fetch bridge quote and placeholder fallback is disabled',
})

/**
 * 与生产一致使用 `state/routing/slice` 模块 id，并覆盖 `setupTests.core` 里对 `useGetQuoteQuery` 的默认假实现，
 * 让本文件走真实 RTK Query；仅在边界 stub `fetch`。
 */
jest.mock('state/routing/slice', () => jest.requireActual('state/routing/slice'))

jest.mock('state/user/hooks', () => ({
  ...jest.requireActual<typeof import('state/user/hooks')>('state/user/hooks'),
  useRouterPreference: jest.fn(),
}))
jest.mock('uniswap/src/features/smartWallet/mismatch/hooks', () => ({
  useIsMismatchAccountQuery: jest.fn(),
}))
jest.mock('hooks/useIsUniswapXSupportedChain', () => ({
  useIsUniswapXSupportedChain: () => true,
}))
jest.mock('uniswap/src/features/transactions/swap/utils/protocols', () => ({
  useUniswapXPriorityOrderFlag: () => false,
}))

/** 驱动真实 `useIsWindowVisible`（读 `document.visibilityState` + `visibilitychange`）。 */
function setDocumentVisibility(visible: boolean): void {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    writable: true,
    value: visible ? 'visible' : 'hidden',
  })
  document.dispatchEvent(new Event('visibilitychange'))
}

function createRoutingStore() {
  return configureStore({
    reducer: { [routingApi.reducerPath]: routingApi.reducer },
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({ serializableCheck: false, immutableCheck: false }).concat(
        routingApi.middleware,
      ),
  })
}

function isRoutingQuotePostFetchCall(call: unknown[]): boolean {
  const input = call[0] as Request | string
  if (typeof input === 'string') {
    const init = call[1] as RequestInit | undefined
    return input.includes('/quote') && (init?.method ?? 'GET').toUpperCase() === 'POST'
  }
  if (input instanceof Request) {
    return input.url.includes('/quote') && input.method.toUpperCase() === 'POST'
  }
  return false
}

function countRoutingQuotePostFetches(fetchSpy: jest.SpiedFunction<typeof fetch>): number {
  return fetchSpy.mock.calls.filter(isRoutingQuotePostFetchCall).length
}

function getFulfilledGetQuoteOriginalArgs(
  store: ReturnType<typeof createRoutingStore>,
): GetQuoteArgs | undefined {
  const slice = (store.getState() as Record<string, unknown>)[routingApi.reducerPath] as
    | { queries?: Record<string, { endpointName?: string; status?: string; originalArgs?: unknown }> }
    | undefined
  if (!slice?.queries) {
    return undefined
  }
  for (const q of Object.values(slice.queries)) {
    if (q?.endpointName === 'getQuote' && q.status === 'fulfilled' && q.originalArgs) {
      return q.originalArgs as GetQuoteArgs
    }
  }
  return undefined
}

const ROUTING_QUOTE_WAIT_TIMEOUT_MS = 5000

/**
 * 与 `hooks/useCsrfToken.test.ts`、`graphql/data/apollo/TokenBalancesProvider.test.tsx` 一致：
 * `waitFor` 内只放**一条**会轮询的 `expect`；不依赖异步的断言放在 `waitFor` 之后。
 */
async function waitForGetQuoteFulfilled(store: ReturnType<typeof createRoutingStore>): Promise<void> {
  await waitFor(() => expect(getFulfilledGetQuoteOriginalArgs(store)).toBeDefined(), {
    timeout: ROUTING_QUOTE_WAIT_TIMEOUT_MS,
  })
}

let fetchSpy: jest.SpiedFunction<typeof fetch>
let popupSpy: jest.SpyInstance

beforeEach(() => {
  setDocumentVisibility(true)
  mocked(useRouterPreference).mockReturnValue([RouterPreference.API, () => undefined])
  mocked(useIsMismatchAccountQuery).mockReturnValue({
    data: false,
    isLoading: false,
    isError: false,
  } as any)

  fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url =
      typeof input === 'string' ? input : input instanceof Request ? input.url : ''
    if (url.includes('/quote')) {
      return new Response(NO_ROUTE_RESPONSE_BODY, {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } })
  })
  popupSpy = jest.spyOn(popupRegistry, 'addPopup').mockImplementation(() => {})
})

afterEach(() => {
  fetchSpy.mockRestore()
  popupSpy.mockRestore()
})

const MOCK_ARGS: GetQuoteArgs = {
  account: undefined,
  amount: USDCAmount.quotient.toString(),
  tokenInAddress: currencyAddressForSwapQuote(USDCAmount.currency),
  tokenInChainId: USDCAmount.currency.chainId,
  tokenInDecimals: USDCAmount.currency.wrapped.decimals,
  tokenInSymbol: USDCAmount.currency.wrapped.symbol,
  tokenOutAddress: currencyAddressForSwapQuote(ETH_MAINNET),
  tokenOutChainId: ETH_MAINNET.wrapped.chainId,
  tokenOutDecimals: ETH_MAINNET.wrapped.decimals,
  tokenOutSymbol: ETH_MAINNET.wrapped.symbol,
  routerPreference: RouterPreference.API,
  tradeType: TradeType.EXACT_INPUT,
  needsWrapIfUniswapX: USDCAmount.currency.isNative,
  uniswapXForceSyntheticQuotes: false,
  sendPortionEnabled: true,
  protocolPreferences: undefined,
  routingType: URAQuoteType.DUTCH_V2,
}

async function renderUseRoutingAPITrade(
  skipFetch: boolean,
  tradeType: TradeType,
  amountSpecified: CurrencyAmount<Currency>,
  otherCurrency: Currency,
  routerPreference: RouterPreference | typeof INTERNAL_ROUTER_PREFERENCE_PRICE,
  statsigGateValues: Record<string, boolean> = {},
) {
  const store = createRoutingStore()
  const wrapper = ({ children }: PropsWithChildren) =>
    React.createElement(StatsigTestProvider, {
      gateValues: statsigGateValues,
      children: React.createElement(Provider, { store, children }),
    })
  const renderResult = renderHook(() => {
    if (routerPreference === INTERNAL_ROUTER_PREFERENCE_PRICE) {
      return useRoutingAPITrade(
        skipFetch,
        tradeType,
        amountSpecified,
        otherCurrency,
        INTERNAL_ROUTER_PREFERENCE_PRICE,
      )
    }
    return useRoutingAPITrade(skipFetch, tradeType, amountSpecified, otherCurrency, routerPreference)
  }, { wrapper })
  await flushProviderAsyncState()
  return { result: renderResult.result, store }
}

describe('#useRoutingAPITrade ExactIn', () => {
  it('does not call routing api when window is not focused for quote requests', async () => {
    setDocumentVisibility(false)

    const { result } = await renderUseRoutingAPITrade(
      false,
      TradeType.EXACT_INPUT,
      USDCAmount,
      ETH_MAINNET,
      RouterPreference.API,
    )

    expect(countRoutingQuotePostFetches(fetchSpy)).toBe(0)
    expect(result.current?.trade).toEqual(undefined)
  })

  it('does call routing api when window is focused for quote requests', async () => {
    setDocumentVisibility(true)

    const { store } = await renderUseRoutingAPITrade(
      false,
      TradeType.EXACT_INPUT,
      USDCAmount,
      ETH_MAINNET,
      RouterPreference.API,
    )

    await waitForGetQuoteFulfilled(store)
    expect(countRoutingQuotePostFetches(fetchSpy)).toBeGreaterThan(0)

    const originalArgs = getFulfilledGetQuoteOriginalArgs(store)!
    expect(originalArgs).toMatchObject({
      tokenInChainId: MOCK_ARGS.tokenInChainId,
      tokenOutChainId: MOCK_ARGS.tokenOutChainId,
      amount: MOCK_ARGS.amount,
      sendPortionEnabled: MOCK_ARGS.sendPortionEnabled,
      tokenInAddress: MOCK_ARGS.tokenInAddress,
      tokenOutAddress: MOCK_ARGS.tokenOutAddress,
    })
  })

  it('treats BridgeQuoteUnavailable as NOT_FOUND to keep UI contract stable', async () => {
    fetchSpy.mockImplementationOnce(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : ''
      if (url.includes('/quote')) {
        return new Response(BRIDGE_UNAVAILABLE_RESPONSE_BODY, {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } })
    })

    const { result, store } = await renderUseRoutingAPITrade(
      false,
      TradeType.EXACT_INPUT,
      USDCAmount,
      ETH_MAINNET,
      RouterPreference.API,
    )

    await waitForGetQuoteFulfilled(store)
    await waitFor(() => {
      expect(result.current.state).toBe(TradeState.NO_ROUTE_FOUND)
    })
    expect(popupSpy).toHaveBeenCalledWith(
      { type: 'bridgeQuoteUnavailable' },
      expect.stringContaining('bridge-quote-unavailable:'),
    )
  })
})

describe('#useRoutingAPITrade pricing', () => {
  it('does not call routing api when window is not focused for price requests', async () => {
    setDocumentVisibility(false)

    const { result } = await renderUseRoutingAPITrade(
      false,
      TradeType.EXACT_INPUT,
      USDCAmount,
      ETH_MAINNET,
      INTERNAL_ROUTER_PREFERENCE_PRICE,
    )

    expect(countRoutingQuotePostFetches(fetchSpy)).toBe(0)
    expect(result.current?.trade).toEqual(undefined)
  })

  it('does call routing api when window is focused for pricing requests', async () => {
    setDocumentVisibility(true)

    const { store } = await renderUseRoutingAPITrade(
      false,
      TradeType.EXACT_INPUT,
      USDCAmount,
      ETH_MAINNET,
      INTERNAL_ROUTER_PREFERENCE_PRICE,
    )

    await waitForGetQuoteFulfilled(store)
    expect(countRoutingQuotePostFetches(fetchSpy)).toBeGreaterThan(0)

    const originalArgs = getFulfilledGetQuoteOriginalArgs(store)!
    expect(originalArgs).toMatchObject({
      tokenInChainId: MOCK_ARGS.tokenInChainId,
      tokenOutChainId: MOCK_ARGS.tokenOutChainId,
      amount: MOCK_ARGS.amount,
      sendPortionEnabled: false,
      routerPreference: INTERNAL_ROUTER_PREFERENCE_PRICE,
    })
  })
})

describe('#useRoutingAPITrade Arbitrum Dutch V3 gate (Statsig)', () => {
  const arbitrumDutchV3GateOn = {
    [getFeatureFlagName(FeatureFlags.ArbitrumDutchV3, FeatureFlagClient.Web)]: true,
  }

  const usdcArbAmount = CurrencyAmount.fromRawAmount(USDC_ARBITRUM, '10000')

  const expectedArbV3Args: Pick<
    GetQuoteArgs,
    | 'amount'
    | 'tokenInAddress'
    | 'tokenInChainId'
    | 'tokenOutAddress'
    | 'tokenOutChainId'
    | 'routingType'
    | 'sendPortionEnabled'
    | 'routerPreference'
  > = {
    amount: usdcArbAmount.quotient.toString(),
    tokenInAddress: currencyAddressForSwapQuote(usdcArbAmount.currency),
    tokenInChainId: usdcArbAmount.currency.chainId,
    tokenOutAddress: currencyAddressForSwapQuote(DAI_ARBITRUM_ONE),
    tokenOutChainId: DAI_ARBITRUM_ONE.chainId,
    routingType: URAQuoteType.DUTCH_V3,
    sendPortionEnabled: true,
    routerPreference: RouterPreference.API,
  }

  const expectedArbV1Args: typeof expectedArbV3Args = {
    ...expectedArbV3Args,
    routingType: URAQuoteType.DUTCH_V1,
  }

  it('uses DUTCH_V3 routing when Arbitrum Dutch V3 gate is on (Arbitrum pair)', async () => {
    setDocumentVisibility(true)

    const { store } = await renderUseRoutingAPITrade(
      false,
      TradeType.EXACT_INPUT,
      usdcArbAmount,
      DAI_ARBITRUM_ONE,
      RouterPreference.API,
      arbitrumDutchV3GateOn,
    )

    await waitForGetQuoteFulfilled(store)
    expect(countRoutingQuotePostFetches(fetchSpy)).toBeGreaterThan(0)

    const originalArgs = getFulfilledGetQuoteOriginalArgs(store)!
    expect(originalArgs).toMatchObject(expectedArbV3Args)
    expect(originalArgs.routingType).toBe(URAQuoteType.DUTCH_V3)
  })

  it('uses DUTCH_V1 routing when Arbitrum Dutch V3 gate is off (empty statsigGateValues)', async () => {
    setDocumentVisibility(true)

    const { store } = await renderUseRoutingAPITrade(
      false,
      TradeType.EXACT_INPUT,
      usdcArbAmount,
      DAI_ARBITRUM_ONE,
      RouterPreference.API,
      {},
    )

    await waitForGetQuoteFulfilled(store)
    expect(countRoutingQuotePostFetches(fetchSpy)).toBeGreaterThan(0)

    const originalArgs = getFulfilledGetQuoteOriginalArgs(store)!
    expect(originalArgs).toMatchObject(expectedArbV1Args)
    expect(originalArgs.routingType).toBe(URAQuoteType.DUTCH_V1)
  })
})
