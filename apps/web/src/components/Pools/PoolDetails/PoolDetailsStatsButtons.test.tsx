import 'test-utils/tokens/mocks'

import userEvent from '@testing-library/user-event'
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
import { render, screen } from 'test-utils/render'
import { useUniswapContext } from 'uniswap/src/contexts/UniswapContext'
import {
  Currency,
  ProtocolVersion,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { dismissTokenWarning } from 'uniswap/src/features/tokens/slice/slice'
import { useSwapFormContext } from 'uniswap/src/features/transactions/swap/contexts/SwapFormContext'

jest.mock('components/AccountDrawer/MiniPortfolio/Pools/useMultiChainPositions')

jest.mock('hooks/useAccount')

jest.mock('uniswap/src/contexts/UniswapContext')

jest.mock('uniswap/src/features/transactions/swap/contexts/SwapFormContext')

describe('PoolDetailsStatsButton', () => {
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

  const useSwapFormContextMock = useSwapFormContext as jest.Mock

  beforeEach(() => {
    jest.clearAllMocks()

    // Setup mocks
    useSwapFormContextMock.mockReturnValue({
      isFiatMode: false,
      updateSwapForm: () => {},
      exactAmountToken: '1',
      exactAmountFiat: '10',
      derivedSwapInfo: {
        currencies: {
          INPUT: {
            currencyId: '0x',
            currency: {} as Currency,
          },
        },
        chainId: UniverseChainId.Mainnet,
        trade: {
          gasFee: {
            value: '10',
            loading: false,
          },
        },
      },
      exactCurrencyField: 'INPUT',
    })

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
    jest.useRealTimers()
  })

  it('loading skeleton shown correctly', () => {
    const { asFragment } = render(<PoolDetailsStatsButtons {...mockProps} loading={true} />)
    expect(asFragment()).toMatchSnapshot()

    expect(screen.getByTestId('pdp-buttons-loading-skeleton')).toBeVisible()
  })

  it('renders both buttons correctly', () => {
    window.history.pushState({}, '', '/swap')
    const { asFragment } = render(<PoolDetailsStatsButtons {...mockProps} />)

    expect(asFragment()).toMatchSnapshot()

    expect(screen.getByTestId('pool-details-add-liquidity-button')).toBeVisible()
    expect(screen.getByTestId('pool-details-swap-button')).toBeVisible()
  })

  it('clicking swap reveals swap modal', async () => {
    render(<PoolDetailsStatsButtons {...mockProps} />)

    await userEvent.click(screen.getByTestId('pool-details-swap-button'))
    expect(screen.getByTestId('pool-details-swap-modal')).toBeVisible()
    expect(screen.getByTestId('pool-details-close-button')).toBeVisible()
  })

  it('clicking add liquidity goes to correct url', async () => {
    render(<PoolDetailsStatsButtons {...mockPropsTokensReversed} />)

    await userEvent.click(screen.getByTestId('pool-details-add-liquidity-button'))
    const { pathname, search } = new URL(globalThis.window.location.href)
    expect(`${pathname}${search}`.toLowerCase()).toBe(
      '/positions/create/v3?currencya=0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2&currencyb=0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48&chain=ethereum',
    )
  })
})
