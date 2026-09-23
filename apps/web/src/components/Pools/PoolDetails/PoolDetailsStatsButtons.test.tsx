import 'test-utils/tokens/mocks'

import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import React from 'react'
import useMultiChainPositions from 'components/AccountDrawer/MiniPortfolio/Pools/useMultiChainPositions'
import { PoolDetailsStatsButtons } from 'components/Pools/PoolDetails/PoolDetailsStatsButtons'
import { useAccount } from 'hooks/useAccount'
import store from 'state'
import { USE_DISCONNECTED_ACCOUNT } from 'test-utils/constants'
import { mocked } from 'test-utils/mocked'
import {
  useMultiChainPositionsReturnValue,
  validBEPoolToken0,
  validBEPoolToken1,
} from 'test-utils/pools/fixtures'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { screen } from 'test-utils/render'
import { WETH9 } from '@uniswap/sdk-core'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { useUniswapContext } from 'uniswap/src/contexts/UniswapContext'
import { ProtocolVersion } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { useDerivedSwapInfo } from 'uniswap/src/features/transactions/swap/contexts/hooks/useDerivedSwapInfo'
import { dismissTokenWarning } from 'uniswap/src/features/tokens/slice/slice'
import { createMockDerivedSwapInfo } from 'uniswap/src/test/fixtures/transactions/swap'

jest.mock('components/AccountDrawer/MiniPortfolio/Pools/useMultiChainPositions', () => ({
  __esModule: true,
  default: jest.fn(),
}))

jest.mock('hooks/useAccount', () => ({
  useAccount: jest.fn(),
}))

// `requireActual` + only `useUniswapContext: jest.fn()` leaves `useAccountMeta` etc. closed over the real hook;
// re-bind helpers to the same mock (see writing-tests.mdc).
jest.mock('uniswap/src/contexts/UniswapContext', () => {
  const actual = jest.requireActual<typeof import('uniswap/src/contexts/UniswapContext')>(
    'uniswap/src/contexts/UniswapContext',
  )
  const useUniswapContext = jest.fn()
  const PassThrough = ({ children }: { children: ReactNode }): JSX.Element => <>{children}</>
  return {
    ...actual,
    useUniswapContext,
    useAccountMeta: (): ReturnType<typeof actual.useAccountMeta> => useUniswapContext()?.account,
    useConnector: (): ReturnType<typeof actual.useConnector> => useUniswapContext()?.connector,
    useProvider: (chainId: number): ReturnType<typeof actual.useProvider> =>
      useUniswapContext()?.useProviderHook(chainId),
    useSigner: (): ReturnType<typeof actual.useSigner> => useUniswapContext()?.signer,
    UniswapProvider: PassThrough,
  }
})

// Real `SwapFormContextProvider` stays enabled: stub swap derivation with a full `DerivedSwapInfo` fixture.
jest.mock('uniswap/src/features/transactions/swap/contexts/hooks/useDerivedSwapInfo', () => ({
  useDerivedSwapInfo: jest.fn(),
}))

// `SwapTxContextProvider` picks legacy vs service-based from a feature flag; mock at context so
// `useSwapTxContext` always sees a value without running approval / tx-request hooks.
jest.mock('uniswap/src/features/transactions/swap/contexts/SwapTxContext', () => {
  const React = jest.requireActual<typeof import('react')>('react')
  const { Routing } = jest.requireActual<typeof import('uniswap/src/data/tradingApi/__generated__/index')>(
    'uniswap/src/data/tradingApi/__generated__/index',
  )
  const actual = jest.requireActual<
    typeof import('uniswap/src/features/transactions/swap/contexts/SwapTxContext')
  >('uniswap/src/features/transactions/swap/contexts/SwapTxContext')

  const mockSwapTxAndGasInfo = {
    routing: Routing.CLASSIC,
    trade: undefined,
    approveTxRequest: undefined,
    revocationTxRequest: undefined,
    gasFee: { value: undefined, isLoading: false, error: null },
    gasFeeEstimation: {},
    permit: undefined,
    swapRequestArgs: undefined,
    unsigned: false,
    txRequests: undefined,
    atomicBatch: false,
  }

  function MockSwapTxContextProvider({
    children,
  }: React.PropsWithChildren): React.ReactElement {
    return React.createElement(actual.SwapTxContext.Provider, {
      value: mockSwapTxAndGasInfo as import('uniswap/src/features/transactions/swap/types/swapTxAndGasInfo').SwapTxAndGasInfo,
    }, children)
  }

  return {
    ...actual,
    SwapTxContextProvider: MockSwapTxContextProvider,
  }
})

function isJsDomXmlHttpRequestResourceError(args: unknown[]): boolean {
  const hasXhrType = (e: unknown): boolean =>
    typeof e === 'object' &&
    e !== null &&
    'type' in e &&
    (e as { type?: string }).type === 'XMLHttpRequest'

  return args.some((a) => {
    if (hasXhrType(a)) {
      return true
    }
    if (a instanceof AggregateError && Array.isArray(a.errors)) {
      return a.errors.some(hasXhrType)
    }
    return false
  })
}

describe('PoolDetailsStatsButton', () => {
  let consoleErrorSpy: jest.SpiedFunction<typeof console.error>

  const mockProps = {
    chainId: UniverseChainId.Mainnet,
    token0: validBEPoolToken0,
    token1: validBEPoolToken1,
    feeTier: 500,
    protocolVersion: ProtocolVersion.V3,
  } as const

  const mockPropsTokensReversed = {
    ...mockProps,
    token0: validBEPoolToken1,
    token1: validBEPoolToken0,
  }

  const useUniswapContextReturnValue = {
    navigateToFiatOnRamp: () => {},
    navigateToSwapFlow: () => {},
    navigateToSendFlow: () => {},
    navigateToReceive: () => {},
    handleShareToken: () => {},
    navigateToTokenDetails: () => {},
    navigateToPoolDetails: () => {},
    navigateToExternalProfile: () => {},
    navigateToNftCollection: () => {},
    onSwapChainsChanged: () => {},
    isSwapTokenSelectorOpen: false,
    setSwapOutputChainId: () => {},
    setIsSwapTokenSelectorOpen: () => {},
    signer: undefined,
    useProviderHook: () => undefined,
  }

  beforeEach(() => {
    jest.clearAllMocks()

    const originalError = console.error.bind(console)
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      // Full `Swap` under PDP mounts token imagery etc.; jsdom loads remote URLs as XHR and logs resource
      // failures while `disableNetConnect` is on. Suppress only that pattern; pass through real errors.
      if (isJsDomXmlHttpRequestResourceError(args)) {
        return
      }
      originalError(...(args as Parameters<typeof console.error>))
    })

    mocked(useDerivedSwapInfo).mockReturnValue(
      createMockDerivedSwapInfo(
        USDC_MAINNET,
        WETH9[UniverseChainId.Mainnet],
        '1000000',
        '1000000000000000',
      ),
    )

    mocked(useAccount).mockReturnValue(USE_DISCONNECTED_ACCOUNT)
    mocked(useMultiChainPositions).mockReturnValue(useMultiChainPositionsReturnValue)
    mocked(useUniswapContext).mockReturnValue(useUniswapContextReturnValue)

    store.dispatch(
      dismissTokenWarning({
        token: {
          chainId: 1,
          address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          symbol: 'USDC',
          name: 'USD Coin',
          decimals: 6,
        },
      }),
    )
    store.dispatch(
      dismissTokenWarning({
        token: {
          chainId: 1,
          address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
          symbol: 'WETH',
          name: 'Wrapped Ether',
          decimals: 18,
        },
      }),
    )
  })

  afterEach(() => {
    consoleErrorSpy.mockRestore()
    jest.useRealTimers()
  })

  it('loading skeleton shown correctly', async () => {
    await renderAndFlush(<PoolDetailsStatsButtons {...mockProps} loading={true} />)

    expect(screen.getByTestId(TestID.PdpButtonsLoadingSkeleton)).toBeVisible()
    expect(screen.queryByTestId(TestID.PoolDetailsAddLiquidityButton)).not.toBeInTheDocument()
    expect(screen.queryByTestId(TestID.PoolDetailsSwapButton)).not.toBeInTheDocument()
  })

  it('renders both buttons correctly', async () => {
    window.history.pushState({}, '', '/swap')
    await renderAndFlush(<PoolDetailsStatsButtons {...mockProps} />)

    expect(screen.getByTestId(TestID.PoolDetailsAddLiquidityButton)).toBeVisible()
    expect(screen.getByTestId(TestID.PoolDetailsSwapButton)).toBeVisible()
    expect(screen.queryByTestId(TestID.PdpButtonsLoadingSkeleton)).not.toBeInTheDocument()
  })

  it('clicking swap reveals swap modal', async () => {
    await renderAndFlush(<PoolDetailsStatsButtons {...mockProps} />)

    await userEvent.click(screen.getByTestId(TestID.PoolDetailsSwapButton))
    expect(screen.getByTestId(TestID.PoolDetailsSwapModal)).toBeVisible()
    expect(screen.getByTestId(TestID.PoolDetailsCloseButton)).toBeVisible()
  })

  it('clicking add liquidity goes to correct url', async () => {
    await renderAndFlush(<PoolDetailsStatsButtons {...mockPropsTokensReversed} />)

    await userEvent.click(screen.getByTestId(TestID.PoolDetailsAddLiquidityButton))
    const { pathname, search } = new URL(globalThis.window.location.href)
    expect(`${pathname}${search}`.toLowerCase()).toBe(
      '/positions/create/v3?currencya=0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2&currencyb=0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48&chain=ethereum',
    )
  })
})
