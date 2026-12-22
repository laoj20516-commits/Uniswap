import { Ether, Token } from '@uniswap/sdk-core'
import { fireEvent } from '@testing-library/react'
import { ETH_ADDRESS } from 'src/app/features/dappRequests/requestContent/EthSend/Swap/constants'
import {
  SwapRequestContent,
  UniswapXSwapRequestContent,
} from 'src/app/features/dappRequests/requestContent/EthSend/Swap/SwapRequestContent'
import { formatUnits } from 'src/app/features/dappRequests/requestContent/EthSend/Swap/utils'
import {
  createMinimalValidUniswapXSwapRequest,
  createMinimalValidUniswapXSwapRequestOutputEth,
  DAI_MAINNET,
  USDC_MAINNET,
} from 'src/app/features/dappRequests/requestContent/EthSend/Swap/uniswapXSwapRequest.fixture'
import type { UniversalRouterCall } from 'src/app/features/dappRequests/types/UniversalRouterTypes'
import { useSwapDetails } from 'src/app/features/dappRequests/requestContent/EthSend/Swap/utils'
import { render, screen } from 'src/test/test-utils'
import { DEFAULT_NATIVE_ADDRESS } from 'uniswap/src/features/chains/chainInfo'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import type { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { GasFeeResult } from 'uniswap/src/features/gas/types'
import { TransactionType } from 'uniswap/src/features/transactions/types/transactionDetails'
import { useCurrencyInfo, useNativeCurrencyInfo } from 'uniswap/src/features/tokens/useCurrencyInfo'
import { buildCurrencyId } from 'uniswap/src/utils/currencyId'

jest.mock('src/app/features/dappRequests/requestContent/EthSend/Swap/SwapDisplay', () => ({
  SwapDisplay: jest.fn(
    (props: { disableConfirm?: boolean; isUniswapX?: boolean; onConfirm?: () => void }) => (
      <div data-testid="swap-display-mock">
        <span data-testid="disable-confirm">{String(props.disableConfirm)}</span>
        <span data-testid="uniswap-x-flag">{String(!!props.isUniswapX)}</span>
        <button type="button" data-testid="confirm-swap" onClick={() => props.onConfirm?.()}>
          confirm
        </button>
      </div>
    ),
  ),
}))

jest.mock('src/app/features/dappRequests/DappRequestQueueContext', () => ({
  useDappRequestQueueContext: jest.fn(() => ({ dappUrl: 'https://mock.dapp' })),
}))

jest.mock('src/app/features/dapp/hooks', () => ({
  useDappLastChainId: jest.fn(() => undefined),
}))

jest.mock('uniswap/src/features/chains/hooks/useEnabledChains', () => ({
  // UniverseChainId.Mainnet — avoid out-of-scope refs inside jest.mock factory
  useEnabledChains: jest.fn(() => ({ defaultChainId: 1 })),
}))

jest.mock('src/app/features/dappRequests/requestContent/EthSend/Swap/utils', () => {
  const actual = jest.requireActual<
    typeof import('src/app/features/dappRequests/requestContent/EthSend/Swap/utils')
  >('src/app/features/dappRequests/requestContent/EthSend/Swap/utils')
  return {
    ...actual,
    useSwapDetails: jest.fn(),
  }
})

jest.mock('uniswap/src/features/tokens/useCurrencyInfo', () => ({
  useCurrencyInfo: jest.fn(),
  useNativeCurrencyInfo: jest.fn(),
}))

import { SwapDisplay } from 'src/app/features/dappRequests/requestContent/EthSend/Swap/SwapDisplay'

const mockedUseSwapDetails = useSwapDetails as jest.MockedFunction<typeof useSwapDetails>
const mockedUseCurrencyInfo = useCurrencyInfo as jest.MockedFunction<typeof useCurrencyInfo>
const mockedUseNativeCurrencyInfo = useNativeCurrencyInfo as jest.MockedFunction<typeof useNativeCurrencyInfo>
const mockedSwapDisplay = SwapDisplay as jest.MockedFunction<typeof SwapDisplay>

function createTestCurrencyInfos(chainId: UniverseChainId): { input: CurrencyInfo; output: CurrencyInfo } {
  const tokenIn = new Token(chainId, '0x1111111111111111111111111111111111111111', 18, 'IN', 'IN')
  const tokenOut = new Token(chainId, '0x2222222222222222222222222222222222222222', 18, 'OUT', 'OUT')
  return {
    input: {
      currency: tokenIn,
      currencyId: buildCurrencyId(chainId, tokenIn.address),
      logoUrl: null,
    },
    output: {
      currency: tokenOut,
      currencyId: buildCurrencyId(chainId, tokenOut.address),
      logoUrl: null,
    },
  }
}

const gasFeeResult: GasFeeResult = {
  isLoading: false,
  error: null,
  value: '0.001',
}

/** Empty calldata: swap I/O comes from mocked `useSwapDetails`; component only reads wrap/unwrap from commands. */
const baseParsedCalldata: UniversalRouterCall = {
  commands: [],
}

describe('SwapRequestContent', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    const { input, output } = createTestCurrencyInfos(UniverseChainId.Mainnet)
    mockedUseSwapDetails.mockReturnValue({
      inputIdentifier: input.currencyId,
      outputIdentifier: output.currencyId,
      inputValue: '1000000000000000000',
      outputValue: '2000000000000000000',
    })
    mockedUseCurrencyInfo.mockImplementation((id?: string) => {
      if (id === input.currencyId) {
        return input
      }
      if (id === output.currencyId) {
        return output
      }
      return undefined
    })
    mockedUseNativeCurrencyInfo.mockReturnValue(undefined)
  })

  it.each([
    ['undefined', undefined, 'undefined'],
    ['false', false, 'false'],
    ['true', true, 'true'],
  ])('when callsAreUnencodable is %s, SwapDisplay disableConfirm string is %s', (_label, callsAreUnencodable, expectedAttr) => {
    const onCancel = jest.fn().mockResolvedValue(undefined)
    const onConfirm = jest.fn().mockResolvedValue(undefined)

    const { getByTestId } = render(
      <SwapRequestContent
        transactionGasFeeResult={gasFeeResult}
        parsedCalldata={baseParsedCalldata}
        callsAreUnencodable={callsAreUnencodable}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    )

    expect(getByTestId('disable-confirm').textContent).toBe(expectedAttr)
    // React 18 passes a second argument (legacy context) to function components
    expect(mockedSwapDisplay.mock.calls[0]?.[0]).toEqual(
      expect.objectContaining({
        disableConfirm: callsAreUnencodable,
        chainId: UniverseChainId.Mainnet,
      }),
    )
  })

  it('calls onConfirm with swap TransactionTypeInfo derived from currency infos and raw amounts', async () => {
    const onCancel = jest.fn().mockResolvedValue(undefined)
    const onConfirm = jest.fn().mockResolvedValue(undefined)
    const { input, output } = createTestCurrencyInfos(UniverseChainId.Mainnet)

    const { getByTestId } = render(
      <SwapRequestContent
        transactionGasFeeResult={gasFeeResult}
        parsedCalldata={baseParsedCalldata}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    )

    fireEvent.click(getByTestId('confirm-swap'))

    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(onConfirm).toHaveBeenCalledWith({
      type: TransactionType.Swap,
      tradeType: 0,
      inputCurrencyId: input.currencyId,
      outputCurrencyId: output.currencyId,
      inputCurrencyAmountRaw: '1000000000000000000',
      expectedOutputCurrencyAmountRaw: '2000000000000000000',
      minimumOutputCurrencyAmountRaw: '2000000000000000000',
    })
  })
})

describe('UniswapXSwapRequestContent', () => {
  describe('ERC20 -> ERC20', () => {
    beforeEach(() => {
      jest.clearAllMocks()
      const usdc = new Token(UniverseChainId.Mainnet, USDC_MAINNET, 6, 'USDC', 'USDC')
      const dai = new Token(UniverseChainId.Mainnet, DAI_MAINNET, 18, 'DAI', 'DAI')
      const usdcInfo: CurrencyInfo = {
        currency: usdc,
        currencyId: buildCurrencyId(UniverseChainId.Mainnet, USDC_MAINNET),
        logoUrl: null,
      }
      const daiInfo: CurrencyInfo = {
        currency: dai,
        currencyId: buildCurrencyId(UniverseChainId.Mainnet, DAI_MAINNET),
        logoUrl: null,
      }
      mockedUseCurrencyInfo.mockImplementation((id?: string) => {
        if (id === usdcInfo.currencyId) {
          return usdcInfo
        }
        if (id === daiInfo.currencyId) {
          return daiInfo
        }
        return undefined
      })
      mockedUseNativeCurrencyInfo.mockReturnValue(undefined)
    })

    it('renders SwapDisplay with isUniswapX and formatted amounts from schema-valid typedData', () => {
      const typedData = createMinimalValidUniswapXSwapRequest(1)

      render(<UniswapXSwapRequestContent typedData={typedData} />)

      expect(screen.getByTestId('uniswap-x-flag').textContent).toBe('true')

      const props = mockedSwapDisplay.mock.calls[0]?.[0] as {
        isUniswapX?: boolean
        chainId?: number
        inputAmount?: string
        outputAmount?: string
      }
      expect(props?.isUniswapX).toBe(true)
      expect(props?.chainId).toBe(UniverseChainId.Mainnet)
      expect(props?.inputAmount).toBe(formatUnits('300000000', 6))
      expect(props?.outputAmount).toBe(formatUnits('289951120815684452958', 18))
    })
  })

  describe('ERC20 -> ETH (ETH_ADDRESS → DEFAULT_NATIVE_ADDRESS)', () => {
    beforeEach(() => {
      jest.clearAllMocks()
      const usdc = new Token(UniverseChainId.Mainnet, USDC_MAINNET, 6, 'USDC', 'USDC')
      const eth = Ether.onChain(UniverseChainId.Mainnet)
      const usdcInfo: CurrencyInfo = {
        currency: usdc,
        currencyId: buildCurrencyId(UniverseChainId.Mainnet, USDC_MAINNET),
        logoUrl: null,
      }
      const nativeEthInfo: CurrencyInfo = {
        currency: eth,
        currencyId: buildCurrencyId(UniverseChainId.Mainnet, DEFAULT_NATIVE_ADDRESS),
        logoUrl: null,
      }
      mockedUseCurrencyInfo.mockImplementation((id?: string) => {
        if (id === usdcInfo.currencyId) {
          return usdcInfo
        }
        if (id === nativeEthInfo.currencyId) {
          return nativeEthInfo
        }
        return undefined
      })
      mockedUseNativeCurrencyInfo.mockReturnValue(undefined)
    })

    it('resolves output currency via DEFAULT_NATIVE_ADDRESS when baseOutputs[0].token is ETH_ADDRESS', () => {
      const typedData = createMinimalValidUniswapXSwapRequestOutputEth(1)

      expect(typedData.message.witness.baseOutputs[0]?.token).toBe(ETH_ADDRESS)

      render(<UniswapXSwapRequestContent typedData={typedData} />)

      const props = mockedSwapDisplay.mock.calls[0]?.[0] as {
        outputCurrencyInfo?: CurrencyInfo
        outputAmount?: string
      }
      expect(props?.outputCurrencyInfo?.currencyId).toBe(
        buildCurrencyId(UniverseChainId.Mainnet, DEFAULT_NATIVE_ADDRESS),
      )
      expect(props?.outputAmount).toBe(formatUnits('1500000000000000000', 18))
    })
  })
})
