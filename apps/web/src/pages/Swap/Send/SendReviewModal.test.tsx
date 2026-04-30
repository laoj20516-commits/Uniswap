import 'test-utils/tokens/mocks'

import { CurrencyAmount } from '@uniswap/sdk-core'
import tryParseCurrencyAmount from 'lib/utils/tryParseCurrencyAmount'
import { SendReviewModal } from 'pages/Swap/Send/SendReviewModal'

type SendReviewModalTestState = NonNullable<typeof globalThis.__sendReviewModalTestState__>

function defaultSendReviewModalTestState(): SendReviewModalTestState {
  return {
    unitagLoading: false,
    ensAvatarLoading: false,
    usdcGasSettled: true,
  }
}

function getSendReviewModalTestState(): SendReviewModalTestState {
  if (!globalThis.__sendReviewModalTestState__) {
    globalThis.__sendReviewModalTestState__ = defaultSendReviewModalTestState()
  }
  return globalThis.__sendReviewModalTestState__
}

function resetSendReviewModalTestState(): void {
  globalThis.__sendReviewModalTestState__ = defaultSendReviewModalTestState()
}

jest.mock('uniswap/src/features/unitags/hooks', () => {
  function state() {
    if (!globalThis.__sendReviewModalTestState__) {
      globalThis.__sendReviewModalTestState__ = {
        unitagLoading: false,
        ensAvatarLoading: false,
        usdcGasSettled: true,
      }
    }
    return globalThis.__sendReviewModalTestState__
  }
  return {
    useUnitagByAddress: () => {
      const s = state()
      return {
        unitag: undefined,
        loading: s.unitagLoading,
        pending: s.unitagLoading,
        fetching: false,
      }
    },
    useUnitagByName: () => ({ unitag: undefined, loading: false }),
  }
})

jest.mock('uniswap/src/features/ens/api', () => {
  function state() {
    if (!globalThis.__sendReviewModalTestState__) {
      globalThis.__sendReviewModalTestState__ = {
        unitagLoading: false,
        ensAvatarLoading: false,
        usdcGasSettled: true,
      }
    }
    return globalThis.__sendReviewModalTestState__
  }
  const idle = { data: undefined, isLoading: false, isPending: false, isFetching: false }
  return {
    ...jest.requireActual<typeof import('uniswap/src/features/ens/api')>('uniswap/src/features/ens/api'),
    useENSName: () => idle,
    useENSAvatar: () => {
      const s = state()
      const loading = s.ensAvatarLoading
      return { data: undefined, isLoading: loading, isPending: loading, isFetching: false }
    },
  }
})

jest.mock('uniswap/src/features/transactions/hooks/useUSDCPrice', () => {
  function state() {
    if (!globalThis.__sendReviewModalTestState__) {
      globalThis.__sendReviewModalTestState__ = {
        unitagLoading: false,
        ensAvatarLoading: false,
        usdcGasSettled: true,
      }
    }
    return globalThis.__sendReviewModalTestState__
  }
  const { CurrencyAmount: CA } = jest.requireActual('@uniswap/sdk-core') as typeof import('@uniswap/sdk-core')
  const { USDC } = jest.requireActual('uniswap/src/constants/tokens') as typeof import('uniswap/src/constants/tokens')
  const fixedUsdcValue = CA.fromRawAmount(USDC, '1000000')
  return {
    STABLECOIN_AMOUNT_OUT: {} as Record<number, never>,
    useUSDCPrice: () => ({ price: undefined, isLoading: false }),
    useUSDCValue: () => {
      const s = state()
      return s.usdcGasSettled ? fixedUsdcValue : null
    },
    useUSDCValueWithStatus: () => {
      const s = state()
      return { value: s.usdcGasSettled ? fixedUsdcValue : null, isLoading: !s.usdcGasSettled }
    },
  }
})

import { MultichainContext } from 'state/multichain/types'
import { SendContext, SendContextType } from 'state/send/SendContext'
import { SwapAndLimitContext } from 'state/swap/types'
import { screen, waitFor, within } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { DAI, nativeOnChain } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { SwapTab } from 'uniswap/src/types/screens/interface'
import { shortenAddress } from 'utilities/src/addresses'

const mockMultichainContextValue = {
  reset: jest.fn(),
  setSelectedChainId: jest.fn(),
  setIsUserSelectedToken: jest.fn(),
  isSwapAndLimitContext: true,
  isUserSelectedToken: false,
  isMultichainContext: true,
}

const mockSwapAndLimitContextValue = {
  currencyState: {
    inputCurrency: DAI,
    outputCurrency: undefined,
  },
  setCurrencyState: jest.fn(),
  currentTab: SwapTab.Limit,
  setCurrentTab: jest.fn(),
}

const gasFeeCurrencyAmount = CurrencyAmount.fromRawAmount(
  nativeOnChain(UniverseChainId.Mainnet),
  '500000000000000',
)

const mockedSendContextFiatInput: SendContextType = {
  sendState: {
    exactAmountToken: undefined,
    exactAmountFiat: '1000',
    recipient: 'hayden.eth',
    inputCurrency: DAI,
    inputInFiat: true,
  },
  derivedSendInfo: {
    exactAmountOut: '100',
    parsedTokenAmount: tryParseCurrencyAmount('100', DAI),
    gasFeeCurrencyAmount,
    recipientData: {
      address: '0x9984b4b4E408e8D618A879e5315BD30952c89103',
      ensName: 'hayden.eth',
    },
  },
  setSendState: jest.fn(),
}

const mockedSendContextTokenInput: SendContextType = {
  sendState: {
    exactAmountToken: '1',
    exactAmountFiat: undefined,
    recipient: '',
    inputCurrency: DAI,
    inputInFiat: false,
  },
  derivedSendInfo: {
    exactAmountOut: '100',
    parsedTokenAmount: tryParseCurrencyAmount('1', DAI),
    gasFeeCurrencyAmount,
    recipientData: {
      address: '0x9984b4b4E408e8D618A879e5315BD30952c89103',
      ensName: 'hayden.eth',
    },
  },
  setSendState: jest.fn(),
}

function renderReviewFiat() {
  return renderAndFlush(
    <MultichainContext.Provider value={mockMultichainContextValue}>
      <SwapAndLimitContext.Provider value={mockSwapAndLimitContextValue}>
        <SendContext.Provider value={mockedSendContextFiatInput}>
          <SendReviewModal isOpen onDismiss={jest.fn()} onConfirm={jest.fn()} />
        </SendContext.Provider>
      </SwapAndLimitContext.Provider>
    </MultichainContext.Provider>,
  )
}

describe('SendCurrencyInputform', () => {
  beforeEach(() => {
    resetSendReviewModalTestState()
  })

  it('should render input in fiat correctly', async () => {
    await renderReviewFiat()
    expect(screen.getByText('$1,000.00')).toBeVisible()
    expect(screen.getByText('100.00 DAI')).toBeVisible()
    expect(screen.getByText('hayden.eth')).toBeVisible()
    expect(
      screen.getByText(shortenAddress('0x9984b4b4E408e8D618A879e5315BD30952c89103')),
    ).toBeVisible()
    const modalComponent = screen.getByTestId('send-review-modal')
    expect(modalComponent).toMatchSnapshot()
  })

  it('should render input in token amount correctly', async () => {
    await renderAndFlush(
      <MultichainContext.Provider value={mockMultichainContextValue}>
        <SwapAndLimitContext.Provider value={mockSwapAndLimitContextValue}>
          <SendContext.Provider value={mockedSendContextTokenInput}>
            <SendReviewModal isOpen onDismiss={jest.fn()} onConfirm={jest.fn()} />
          </SendContext.Provider>
        </SwapAndLimitContext.Provider>
      </MultichainContext.Provider>,
    )
    expect(screen.getByText('$100.00')).toBeVisible()
    expect(screen.getByText('1.00 DAI')).toBeVisible()
    expect(screen.getByText('hayden.eth')).toBeVisible()
    expect(
      screen.getByText(shortenAddress('0x9984b4b4E408e8D618A879e5315BD30952c89103')),
    ).toBeVisible()
    const modalComponent = screen.getByTestId('send-review-modal')
    expect(modalComponent).toMatchSnapshot()
  })

  it('shows Identicon loader while unitags then ENS avatar resolve, then Unicon', async () => {
    const s = getSendReviewModalTestState()
    s.unitagLoading = true
    s.ensAvatarLoading = false

    const { rerender } = await renderReviewFiat()
    const modal = screen.getByTestId('send-review-modal')
    expect(within(modal).getByTestId('IdenticonLoader')).toBeInTheDocument()

    s.unitagLoading = false
    s.ensAvatarLoading = true
    rerender(
      <MultichainContext.Provider value={mockMultichainContextValue}>
        <SwapAndLimitContext.Provider value={mockSwapAndLimitContextValue}>
          <SendContext.Provider value={mockedSendContextFiatInput}>
            <SendReviewModal isOpen onDismiss={jest.fn()} onConfirm={jest.fn()} />
          </SendContext.Provider>
        </SwapAndLimitContext.Provider>
      </MultichainContext.Provider>,
    )
    expect(within(modal).getByTestId('IdenticonLoader')).toBeInTheDocument()

    s.ensAvatarLoading = false
    rerender(
      <MultichainContext.Provider value={mockMultichainContextValue}>
        <SwapAndLimitContext.Provider value={mockSwapAndLimitContextValue}>
          <SendContext.Provider value={mockedSendContextFiatInput}>
            <SendReviewModal isOpen onDismiss={jest.fn()} onConfirm={jest.fn()} />
          </SendContext.Provider>
        </SwapAndLimitContext.Provider>
      </MultichainContext.Provider>,
    )

    await waitFor(() => {
      expect(within(screen.getByTestId('send-review-modal')).queryByTestId('IdenticonLoader')).toBeNull()
    })
  })

  it('shows network cost placeholder until gas USD settles', async () => {
    const s = getSendReviewModalTestState()
    s.usdcGasSettled = false

    const { rerender } = await renderReviewFiat()
    const modal = screen.getByTestId('send-review-modal')
    const networkCostRow = within(modal).getByText('Network cost').parentElement?.parentElement
    expect(networkCostRow).toBeTruthy()
    expect(within(networkCostRow as HTMLElement).getByText('-')).toBeVisible()

    s.usdcGasSettled = true
    rerender(
      <MultichainContext.Provider value={mockMultichainContextValue}>
        <SwapAndLimitContext.Provider value={mockSwapAndLimitContextValue}>
          <SendContext.Provider value={mockedSendContextFiatInput}>
            <SendReviewModal isOpen onDismiss={jest.fn()} onConfirm={jest.fn()} />
          </SendContext.Provider>
        </SwapAndLimitContext.Provider>
      </MultichainContext.Provider>,
    )

    expect(within(modal).getByText('$1.00')).toBeVisible()
  })
})
