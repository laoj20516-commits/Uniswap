import 'test-utils/tokens/mocks'

import { permit2Address } from '@uniswap/permit2-sdk'
import { TradeType as MockTradeType, Token } from '@uniswap/sdk-core'
import { getCurrency } from 'components/AccountDrawer/MiniPortfolio/Activity/getCurrency'
import {
  currencyToMinimalCurrencyInfo,
  signatureToActivity,
  transactionToActivity,
  useLocalActivities,
} from 'components/AccountDrawer/MiniPortfolio/Activity/parseLocal'
import { SignatureDetails, SignatureType } from 'state/signatures/types'
import {
  ExactInputSwapTransactionInfo,
  ExactOutputSwapTransactionInfo,
  TransactionDetails,
  TransactionInfo,
} from 'state/transactions/types'
import { TransactionType } from 'uniswap/src/features/transactions/types/transactionDetails'
import { mocked } from 'test-utils/mocked'
import { act } from 'test-utils/render'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import { UniswapXOrderStatus } from 'types/uniswapx'
import {
  DAI as MockDAI,
  USDC_MAINNET as MockUSDC_MAINNET,
  USDT as MockUSDT,
  nativeOnChain,
} from 'uniswap/src/constants/tokens'
import { TransactionStatus } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { useFormatter } from 'utils/formatNumbers'

function mockSwapInfo(
  type: MockTradeType,
  inputCurrency: Token,
  inputCurrencyAmountRaw: string,
  outputCurrency: Token,
  outputCurrencyAmountRaw: string,
): ExactInputSwapTransactionInfo | ExactOutputSwapTransactionInfo {
  if (type === MockTradeType.EXACT_INPUT) {
    return {
      type: TransactionType.Swap,
      tradeType: MockTradeType.EXACT_INPUT,
      inputCurrencyId: inputCurrency.address,
      inputCurrencyAmountRaw,
      outputCurrencyId: outputCurrency.address,
      expectedOutputCurrencyAmountRaw: outputCurrencyAmountRaw,
      minimumOutputCurrencyAmountRaw: outputCurrencyAmountRaw,
      isUniswapXOrder: false,
    }
  } else {
    return {
      type: TransactionType.Swap,
      tradeType: MockTradeType.EXACT_OUTPUT,
      inputCurrencyId: inputCurrency.address,
      expectedInputCurrencyAmountRaw: inputCurrencyAmountRaw,
      maximumInputCurrencyAmountRaw: inputCurrencyAmountRaw,
      outputCurrencyId: outputCurrency.address,
      outputCurrencyAmountRaw,
      isUniswapXOrder: false,
    }
  }
}

const mockAccount1 = '0x000000000000000000000000000000000000000001'
const mockAccount2 = '0x000000000000000000000000000000000000000002'
const mockChainId = UniverseChainId.Mainnet
const mockSpenderAddress = permit2Address(mockChainId)
const mockCurrencyAmountRaw = '1000000000000000000'
const mockCurrencyAmountRawUSDC = '1000000'
const mockApprovalAmountRaw = '10000000'

function mockHash(id: string, status: TransactionStatus = TransactionStatus.Confirmed) {
  return id + status
}

function mockCommonFields(id: string, account = mockAccount2, status: TransactionStatus) {
  const hash = mockHash(id, status)
  return {
    status,
    hash,
    from: account,
    txHash: hash,
    addedTime: 0,
  }
}

function mockMultiStatus(info: TransactionInfo, id: string): [TransactionDetails, number][] {
  // Mocks a transaction with multiple statuses
  return [
    [
      {
        info,
        ...mockCommonFields(id, mockAccount2, TransactionStatus.Pending),
      } as unknown as TransactionDetails,
      mockChainId,
    ],
    [
      {
        info,
        ...mockCommonFields(id, mockAccount2, TransactionStatus.Confirmed),
      } as unknown as TransactionDetails,
      mockChainId,
    ],
    [
      {
        info,
        ...mockCommonFields(id, mockAccount2, TransactionStatus.Failed),
      } as unknown as TransactionDetails,
      mockChainId,
    ],
  ]
}

jest.mock('../../../../state/transactions/hooks', () => {
  return {
    ...jest.requireActual('../../../../state/transactions/hooks'),
    useMultichainTransactions: (): [TransactionDetails, number][] => {
      return [
        [
          {
            info: mockSwapInfo(
              MockTradeType.EXACT_INPUT,
              MockUSDC_MAINNET,
              mockCurrencyAmountRawUSDC,
              MockDAI,
              mockCurrencyAmountRaw,
            ),
            ...mockCommonFields('0x123', mockAccount1, TransactionStatus.Confirmed),
          } as TransactionDetails,
          mockChainId,
        ],
        ...mockMultiStatus(
          mockSwapInfo(
            MockTradeType.EXACT_OUTPUT,
            MockUSDC_MAINNET,
            mockCurrencyAmountRawUSDC,
            MockDAI,
            mockCurrencyAmountRaw,
          ),
          '0xswap_exact_input',
        ),
        ...mockMultiStatus(
          mockSwapInfo(
            MockTradeType.EXACT_INPUT,
            MockUSDC_MAINNET,
            mockCurrencyAmountRawUSDC,
            MockDAI,
            mockCurrencyAmountRaw,
          ),
          '0xswap_exact_output',
        ),
        ...mockMultiStatus(
          {
            type: TransactionType.Approve,
            tokenAddress: MockDAI.address,
            spender: mockSpenderAddress,
            approvalAmount: mockApprovalAmountRaw,
          },
          '0xapproval',
        ),
        ...mockMultiStatus(
          {
            type: TransactionType.Approve,
            tokenAddress: MockUSDT.address,
            spender: mockSpenderAddress,
            approvalAmount: '0',
          },
          '0xrevoke_approval',
        ),
        ...mockMultiStatus(
          {
            type: TransactionType.Wrap,
            unwrapped: false,
            currencyAmountRaw: mockCurrencyAmountRaw,
          },
          '0xwrap',
        ),
        ...mockMultiStatus(
          {
            type: TransactionType.Wrap,
            unwrapped: true,
            currencyAmountRaw: mockCurrencyAmountRaw,
          },
          '0xunwrap',
        ),
        ...mockMultiStatus(
          {
            type: TransactionType.Liquidity,
            webType: 9, // WebTransactionType.ADD_LIQUIDITY_V3_POOL
            inputCurrencyId: MockUSDC_MAINNET.address,
            outputCurrencyId: MockDAI.address,
            createPool: false,
            baseCurrencyId: MockUSDC_MAINNET.address,
            quoteCurrencyId: MockDAI.address,
            feeAmount: 500,
            expectedAmountBaseRaw: mockCurrencyAmountRawUSDC,
            expectedAmountQuoteRaw: mockCurrencyAmountRaw,
          },
          '0xadd_liquidity_v3',
        ),
        ...mockMultiStatus(
          {
            type: TransactionType.Liquidity,
            webType: 13, // WebTransactionType.REMOVE_LIQUIDITY_V3
            inputCurrencyId: MockUSDC_MAINNET.address,
            outputCurrencyId: MockDAI.address,
            baseCurrencyId: MockUSDC_MAINNET.address,
            quoteCurrencyId: MockDAI.address,
            expectedAmountBaseRaw: mockCurrencyAmountRawUSDC,
            expectedAmountQuoteRaw: mockCurrencyAmountRaw,
          },
          '0xremove_liquidity_v3',
        ),
        ...mockMultiStatus(
          {
            type: TransactionType.Liquidity,
            webType: 10, // WebTransactionType.ADD_LIQUIDITY_V2_POOL
            inputCurrencyId: MockUSDC_MAINNET.address,
            outputCurrencyId: MockDAI.address,
            baseCurrencyId: MockUSDC_MAINNET.address,
            quoteCurrencyId: MockDAI.address,
            expectedAmountBaseRaw: mockCurrencyAmountRawUSDC,
            expectedAmountQuoteRaw: mockCurrencyAmountRaw,
          },
          '0xadd_liquidity_v2',
        ),
        ...mockMultiStatus(
          {
            type: TransactionType.Liquidity,
            webType: 12, // WebTransactionType.COLLECT_FEES
            inputCurrencyId: MockUSDC_MAINNET.address,
            outputCurrencyId: MockDAI.address,
            token0CurrencyId: MockUSDC_MAINNET.address,
            token1CurrencyId: MockDAI.address,
            token0CurrencyAmountRaw: mockCurrencyAmountRawUSDC,
            token1CurrencyAmountRaw: mockCurrencyAmountRaw,
          },
          '0xcollect_fees',
        ),
        ...mockMultiStatus(
          {
            type: TransactionType.Liquidity,
            webType: 11, // WebTransactionType.MIGRATE_LIQUIDITY_V2_TO_V3
            inputCurrencyId: MockUSDC_MAINNET.address,
            outputCurrencyId: MockDAI.address,
            baseCurrencyId: MockUSDC_MAINNET.address,
            quoteCurrencyId: MockDAI.address,
            isFork: false,
          },
          '0xmigrate_v3_liquidity',
        ),
      ]
    },
  }
})

describe('parseLocalActivity', () => {
  it('returns swap activity fields with known tokens, exact input', async () => {
    const { formatNumber } = (await renderHookAndFlush(() => useFormatter())).result.current

    const details = {
      info: mockSwapInfo(
        MockTradeType.EXACT_INPUT,
        MockUSDC_MAINNET,
        mockCurrencyAmountRawUSDC,
        MockDAI,
        mockCurrencyAmountRaw,
      ),
      hash: '0x123',
      status: TransactionStatus.Confirmed,
    } as TransactionDetails
    const chainId = UniverseChainId.Mainnet
    const result = await transactionToActivity(details, chainId, formatNumber)
    expect(result).toEqual({
      chainId: 1,
      currencyInfos: [
        currencyToMinimalCurrencyInfo(MockUSDC_MAINNET),
        currencyToMinimalCurrencyInfo(MockDAI),
      ],
      descriptor: '1.00 USDC for 1.00 DAI',
      hash: '0x123',
      from: undefined,
      status: 'CONFIRMED',
      timestamp: NaN,
      title: 'Swapped',
    })
  })

  it('returns swap activity fields with known tokens, exact output', async () => {
    const { formatNumber } = (await renderHookAndFlush(() => useFormatter())).result.current

    const details = {
      info: mockSwapInfo(
        MockTradeType.EXACT_OUTPUT,
        MockUSDC_MAINNET,
        mockCurrencyAmountRawUSDC,
        MockDAI,
        mockCurrencyAmountRaw,
      ),
      hash: '0x123',
      status: TransactionStatus.Confirmed,
    } as TransactionDetails
    const chainId = UniverseChainId.Mainnet
    const result = await transactionToActivity(details, chainId, formatNumber)
    expect(result).toMatchObject({
      chainId: 1,
      currencyInfos: [
        currencyToMinimalCurrencyInfo(MockUSDC_MAINNET),
        currencyToMinimalCurrencyInfo(MockDAI),
      ],
      descriptor: '1.00 USDC for 1.00 DAI',
      status: 'CONFIRMED',
      title: 'Swapped',
    })
  })

  it('returns swap activity fields with unknown tokens', async () => {
    mocked(getCurrency).mockImplementation(async () => undefined)

    const { formatNumber } = (await renderHookAndFlush(() => useFormatter())).result.current

    const details = {
      info: mockSwapInfo(
        MockTradeType.EXACT_INPUT,
        MockUSDC_MAINNET,
        mockCurrencyAmountRawUSDC,
        MockDAI,
        mockCurrencyAmountRaw,
      ),
      hash: '0x123',
      status: TransactionStatus.Confirmed,
    } as TransactionDetails
    const chainId = UniverseChainId.Mainnet
    const result = await transactionToActivity(details, chainId, formatNumber)
    expect(result).toMatchObject({
      chainId: 1,
      currencyInfos: [undefined, undefined],
      descriptor: 'Unknown for Unknown',
      status: 'CONFIRMED',
      title: 'Swapped',
    })
  })

  it('only returns activity for the current account', async () => {
    const { result: result1, waitFor } = await renderHookAndFlush(() => useLocalActivities(mockAccount1))
    const { result: result2 } = await renderHookAndFlush(() => useLocalActivities(mockAccount2))

    await waitFor(() => {
      expect(Object.values(result1.current)).toHaveLength(1)
      expect(Object.values(result2.current)).toHaveLength(33)
    })
  })

  it('Properly uses correct tense of activity title based on tx status', async () => {
    const { result, waitFor } = await renderHookAndFlush(() => useLocalActivities(mockAccount2))

    await act(async () => {
      await waitFor(() => {
        expect(result.current[mockHash('0xswap_exact_input')]).toBeDefined()
      })
    })

    expect(
      result.current[mockHash('0xswap_exact_input', TransactionStatus.Pending)]?.title,
    ).toEqual('Swapping')
    expect(
      result.current[mockHash('0xswap_exact_input', TransactionStatus.Confirmed)]?.title,
    ).toEqual('Swapped')
    expect(result.current[mockHash('0xswap_exact_input', TransactionStatus.Failed)]?.title).toEqual(
      'Swap failed',
    )
  })

  it('Adapts Swap exact input to Activity type', async () => {
    const hash = mockHash('0xswap_exact_input')
    const { result, waitFor } = await renderHookAndFlush(() => useLocalActivities(mockAccount2))

    await act(async () => {
      await waitFor(() => {
        expect(result.current[hash]).toBeDefined()
      })
    })

    expect(result.current[hash]).toMatchObject({
      chainId: mockChainId,
      currencyInfos: [
        currencyToMinimalCurrencyInfo(MockUSDC_MAINNET),
        currencyToMinimalCurrencyInfo(MockDAI),
      ],
      title: 'Swapped',
      descriptor: `1.00 ${MockUSDC_MAINNET.symbol} for 1.00 ${MockDAI.symbol}`,
      hash,
      status: TransactionStatus.Confirmed,
      from: mockAccount2,
    })
  })

  it('Adapts Swap exact output to Activity type', async () => {
    const hash = mockHash('0xswap_exact_output')
    const { result, waitFor } = await renderHookAndFlush(() => useLocalActivities(mockAccount2))

    await act(async () => {
      await waitFor(() => {
        expect(result.current[hash]).toBeDefined()
      })
    })

    expect(result.current[hash]).toMatchObject({
      chainId: mockChainId,
      currencyInfos: [
        currencyToMinimalCurrencyInfo(MockUSDC_MAINNET),
        currencyToMinimalCurrencyInfo(MockDAI),
      ],
      title: 'Swapped',
      descriptor: `1.00 ${MockUSDC_MAINNET.symbol} for 1.00 ${MockDAI.symbol}`,
      hash,
      status: TransactionStatus.Confirmed,
      from: mockAccount2,
    })
  })

  it('Adapts Approval to Activity type', async () => {
    const hash = mockHash('0xapproval')
    const { result, waitFor } = await renderHookAndFlush(() => useLocalActivities(mockAccount2))

    await act(async () => {
      await waitFor(() => {
        expect(result.current[hash]).toBeDefined()
      })
    })

    expect(result.current[hash]).toMatchObject({
      chainId: mockChainId,
      currencyInfos: [currencyToMinimalCurrencyInfo(MockDAI)],
      title: 'Approved',
      descriptor: MockDAI.symbol,
      hash,
      status: TransactionStatus.Confirmed,
      from: mockAccount2,
    })
  })

  it('Adapts Revoke Approval to Activity type', async () => {
    const hash = mockHash('0xrevoke_approval')
    const { result, waitFor } = await renderHookAndFlush(() => useLocalActivities(mockAccount2))

    await act(async () => {
      await waitFor(() => {
        expect(result.current[hash]).toBeDefined()
      })
    })

    expect(result.current[hash]).toMatchObject({
      chainId: mockChainId,
      currencyInfos: [currencyToMinimalCurrencyInfo(MockUSDT)],
      title: 'Revoked approval',
      descriptor: MockUSDT.symbol,
      hash,
      status: TransactionStatus.Confirmed,
    })
  })

  it('Adapts Wrap to Activity type', async () => {
    const hash = mockHash('0xwrap')
    const { result, waitFor } = await renderHookAndFlush(() => useLocalActivities(mockAccount2))

    const native = nativeOnChain(mockChainId)

    await act(async () => {
      await waitFor(() => {
        expect(result.current[hash]).toBeDefined()
      })
    })

    expect(result.current[hash]).toMatchObject({
      chainId: mockChainId,
      currencyInfos: [
        currencyToMinimalCurrencyInfo(native),
        currencyToMinimalCurrencyInfo(native.wrapped),
      ],
      title: 'Wrapped',
      descriptor: `1.00 ${native.symbol} for 1.00 ${native.wrapped.symbol}`,
      hash,
      status: TransactionStatus.Confirmed,
      from: mockAccount2,
    })
  })

  it('Adapts Unwrap to Activity type', async () => {
    const hash = mockHash('0xunwrap')
    const { result, waitFor } = await renderHookAndFlush(() => useLocalActivities(mockAccount2))

    const native = nativeOnChain(mockChainId)

    await act(async () => {
      await waitFor(() => {
        expect(result.current[hash]).toBeDefined()
      })
    })

    expect(result.current[hash]).toMatchObject({
      chainId: mockChainId,
      currencyInfos: [
        currencyToMinimalCurrencyInfo(native.wrapped),
        currencyToMinimalCurrencyInfo(native),
      ],
      title: 'Unwrapped',
      descriptor: `1.00 ${native.wrapped.symbol} for 1.00 ${native.symbol}`,
      hash,
      status: TransactionStatus.Confirmed,
      from: mockAccount2,
    })
  })

  it('Adapts AddLiquidityV3 to Activity type', async () => {
    const hash = mockHash('0xadd_liquidity_v3')
    const { result, waitFor } = await renderHookAndFlush(() => useLocalActivities(mockAccount2))

    await act(async () => {
      await waitFor(() => {
        expect(result.current[hash]).toBeDefined()
      })
    })

    expect(result.current[hash]).toMatchObject({
      chainId: mockChainId,
      currencyInfos: [
        currencyToMinimalCurrencyInfo(MockUSDC_MAINNET),
        currencyToMinimalCurrencyInfo(MockDAI),
      ],
      title: 'Added liquidity',
      descriptor: `1.00 ${MockUSDC_MAINNET.symbol} and 1.00 ${MockDAI.symbol}`,
      hash,
      status: TransactionStatus.Confirmed,
      from: mockAccount2,
    })
  })

  it('Adapts RemoveLiquidityV3 to Activity type', async () => {
    const hash = mockHash('0xremove_liquidity_v3')
    const { result, waitFor } = await renderHookAndFlush(() => useLocalActivities(mockAccount2))

    await act(async () => {
      await waitFor(() => {
        expect(result.current[hash]).toBeDefined()
      })
    })

    expect(result.current[hash]).toMatchObject({
      chainId: mockChainId,
      currencyInfos: [
        currencyToMinimalCurrencyInfo(MockUSDC_MAINNET),
        currencyToMinimalCurrencyInfo(MockDAI),
      ],
      title: 'Removed liquidity',
      descriptor: `1.00 ${MockUSDC_MAINNET.symbol} and 1.00 ${MockDAI.symbol}`,
      hash,
      status: TransactionStatus.Confirmed,
      from: mockAccount2,
    })
  })

  it('Adapts RemoveLiquidityV2 to Activity type', async () => {
    const hash = mockHash('0xadd_liquidity_v2')
    const { result, waitFor } = await renderHookAndFlush(() => useLocalActivities(mockAccount2))

    await act(async () => {
      await waitFor(() => {
        expect(result.current[hash]).toBeDefined()
      })
    })

    expect(result.current[hash]).toMatchObject({
      chainId: mockChainId,
      currencyInfos: [
        currencyToMinimalCurrencyInfo(MockUSDC_MAINNET),
        currencyToMinimalCurrencyInfo(MockDAI),
      ],
      title: 'Added V2 liquidity',
      descriptor: `1.00 ${MockUSDC_MAINNET.symbol} and 1.00 ${MockDAI.symbol}`,
      hash,
      status: TransactionStatus.Confirmed,
      from: mockAccount2,
    })
  })

  it('Adapts CollectFees to Activity type', async () => {
    const hash = mockHash('0xcollect_fees')
    const { result, waitFor } = await renderHookAndFlush(() => useLocalActivities(mockAccount2))

    await act(async () => {
      await waitFor(() => {
        expect(result.current[hash]).toBeDefined()
      })
    })

    expect(result.current[hash]).toMatchObject({
      chainId: mockChainId,
      currencyInfos: [
        currencyToMinimalCurrencyInfo(MockUSDC_MAINNET),
        currencyToMinimalCurrencyInfo(MockDAI),
      ],
      title: 'Collected fees',
      descriptor: `1.00 ${MockUSDC_MAINNET.symbol} and 1.00 ${MockDAI.symbol}`,
      hash,
      status: TransactionStatus.Confirmed,
      from: mockAccount2,
    })
  })

  it('Adapts MigrateLiquidityV3 to Activity type', async () => {
    const hash = mockHash('0xmigrate_v3_liquidity')
    const { result, waitFor } = await renderHookAndFlush(() => useLocalActivities(mockAccount2))

    await act(async () => {
      await waitFor(() => {
        expect(result.current[hash]).toBeDefined()
      })
    })

    expect(result.current[hash]).toMatchObject({
      chainId: mockChainId,
      currencyInfos: [
        currencyToMinimalCurrencyInfo(MockUSDC_MAINNET),
        currencyToMinimalCurrencyInfo(MockDAI),
      ],
      title: 'Migrated liquidity',
      descriptor: `${MockUSDC_MAINNET.symbol} and ${MockDAI.symbol}`,
      hash,
      status: TransactionStatus.Confirmed,
      from: mockAccount2,
    })
  })

  it('Signature to activity - returns undefined if is filled onchain order', async () => {
    const { formatNumber } = (await renderHookAndFlush(() => useFormatter())).result.current

    expect(
      await signatureToActivity(
        {
          type: SignatureType.SIGN_UNISWAPX_ORDER,
          status: UniswapXOrderStatus.FILLED,
        } as SignatureDetails,
        formatNumber,
      ),
    ).toBeUndefined()
  })

  it('Signature to activity - returns activity if is cancelled onchain order', async () => {
    const { formatNumber } = (await renderHookAndFlush(() => useFormatter())).result.current

    expect(
      await signatureToActivity(
        {
          type: SignatureType.SIGN_UNISWAPX_ORDER,
          status: UniswapXOrderStatus.CANCELLED,
          chainId: UniverseChainId.Mainnet,
          swapInfo: mockSwapInfo(
            MockTradeType.EXACT_INPUT,
            MockUSDC_MAINNET,
            mockCurrencyAmountRawUSDC,
            MockDAI,
            mockCurrencyAmountRaw,
          ),
        } as SignatureDetails,
        formatNumber,
      ),
    ).toEqual({
      chainId: 1,
      currencyInfos: [
        currencyToMinimalCurrencyInfo(MockUSDC_MAINNET),
        currencyToMinimalCurrencyInfo(MockDAI),
      ],
      descriptor: '1.00 USDC for 1.00 DAI',
      from: undefined,
      hash: undefined,
      offchainOrderDetails: {
        chainId: 1,
        status: 'cancelled',
        swapInfo: {
          expectedOutputCurrencyAmountRaw: '1000000000000000000',
          inputCurrencyAmountRaw: '1000000',
          inputCurrencyId: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
          isUniswapXOrder: false,
          minimumOutputCurrencyAmountRaw: '1000000000000000000',
          outputCurrencyId: '0x6B175474E89094C44Da98b954EedeAC495271d0F',
          tradeType: 0,
          type: 'swap',
        },
        type: 'signUniswapXOrder',
      },
      prefixIconSrc: undefined,
      status: 'FAILED',
      statusMessage: undefined,
      timestamp: undefined,
      title: 'Swap cancelled',
    })
  })
})
