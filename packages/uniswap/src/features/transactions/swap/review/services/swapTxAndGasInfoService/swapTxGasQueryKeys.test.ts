import { Routing } from 'uniswap/src/data/tradingApi/__generated__'
import type { ApprovalTxInfo } from 'uniswap/src/features/transactions/swap/contexts/hooks/useTokenApprovalInfo'
import type { SwapTxAndGasInfoParameters } from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/swapTxAndGasInfoService'
import {
  getSwapTxAndGasInfoQueryKeySegment,
  getTradelessQueryKeySegmentFromDerived,
} from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/swapTxGasQueryKeys'
import type { DerivedSwapInfo } from 'uniswap/src/features/transactions/swap/types/derivedSwapInfo'
import type { Trade } from 'uniswap/src/features/transactions/swap/types/trade'
import { WrapType } from 'uniswap/src/features/transactions/types/wrap'
import { CurrencyField } from 'uniswap/src/types/currency'

describe('getSwapTxAndGasInfoQueryKeySegment', () => {
  it('should use withTrade segment when trade is present', () => {
    const params = {
      trade: {
        quote: { requestId: 'quote-req-1' },
        routing: Routing.BRIDGE,
      } as Trade,
      derivedSwapInfo: {} as DerivedSwapInfo,
      approvalTxInfo: {
        tokenApprovalInfo: { action: 'permit2-approve' },
      } as ApprovalTxInfo,
    } satisfies SwapTxAndGasInfoParameters<Trade>

    expect(getSwapTxAndGasInfoQueryKeySegment(params)).toEqual({
      kind: 'withTrade',
      requestId: 'quote-req-1',
      routing: Routing.BRIDGE,
      approvalAction: 'permit2-approve',
      canBatchTransactions: false,
      isBatchingCapabilityPending: false,
      swapDelegationAddress: null,
    })
  })

  it('should include canBatchTransactions in withTrade segment when batching is enabled', () => {
    const params = {
      trade: {
        quote: { requestId: 'quote-req-2' },
        routing: Routing.CLASSIC,
      } as Trade,
      derivedSwapInfo: {} as DerivedSwapInfo,
      approvalTxInfo: {
        tokenApprovalInfo: { action: 'none' },
      } as ApprovalTxInfo,
      canBatchTransactions: true,
    } satisfies SwapTxAndGasInfoParameters<Trade>

    expect(getSwapTxAndGasInfoQueryKeySegment(params)).toEqual({
      kind: 'withTrade',
      requestId: 'quote-req-2',
      routing: Routing.CLASSIC,
      approvalAction: 'none',
      canBatchTransactions: true,
      isBatchingCapabilityPending: false,
      swapDelegationAddress: null,
    })
  })

  it('should include isBatchingCapabilityPending in withTrade segment while capabilities load', () => {
    const params = {
      trade: {
        quote: { requestId: 'quote-req-pending' },
        routing: Routing.CLASSIC,
      } as Trade,
      derivedSwapInfo: {} as DerivedSwapInfo,
      approvalTxInfo: {
        tokenApprovalInfo: { action: 'none' },
      } as ApprovalTxInfo,
      isBatchingCapabilityPending: true,
    } satisfies SwapTxAndGasInfoParameters<Trade>

    expect(getSwapTxAndGasInfoQueryKeySegment(params)).toEqual({
      kind: 'withTrade',
      requestId: 'quote-req-pending',
      routing: Routing.CLASSIC,
      approvalAction: 'none',
      canBatchTransactions: false,
      isBatchingCapabilityPending: true,
      swapDelegationAddress: null,
    })
  })

  it('should include swapDelegationAddress in withTrade segment for EIP-7702', () => {
    const params = {
      trade: {
        quote: { requestId: 'quote-req-3' },
        routing: Routing.CLASSIC,
      } as Trade,
      derivedSwapInfo: {} as DerivedSwapInfo,
      approvalTxInfo: {
        tokenApprovalInfo: { action: 'none' },
      } as ApprovalTxInfo,
      swapDelegationAddress: '0xAbCDEF0000000000000000000000000000000001',
    } satisfies SwapTxAndGasInfoParameters<Trade>

    expect(getSwapTxAndGasInfoQueryKeySegment(params)).toEqual({
      kind: 'withTrade',
      requestId: 'quote-req-3',
      routing: Routing.CLASSIC,
      approvalAction: 'none',
      canBatchTransactions: false,
      isBatchingCapabilityPending: false,
      swapDelegationAddress: '0xabcdef0000000000000000000000000000000001',
    })
  })

  it('should use tradeless segment when trade is undefined', () => {
    const inputAmount = { toExact: (): string => '1.0' }
    const outputAmount = { toExact: (): string => '2.0' }
    const params = {
      trade: undefined,
      derivedSwapInfo: {
        wrapType: WrapType.Wrap,
        currencies: {
          input: { currencyId: 'eth' },
          output: { currencyId: 'weth' },
        },
        currencyAmounts: {
          [CurrencyField.INPUT]: inputAmount,
          [CurrencyField.OUTPUT]: outputAmount,
        },
      } as DerivedSwapInfo,
      approvalTxInfo: {
        tokenApprovalInfo: { action: 'none' },
      } as ApprovalTxInfo,
    } satisfies SwapTxAndGasInfoParameters<undefined>

    expect(getSwapTxAndGasInfoQueryKeySegment(params)).toEqual({
      kind: 'tradeless',
      wrapType: WrapType.Wrap,
      inputCurrencyId: 'eth',
      outputCurrencyId: 'weth',
      inputAmount: '1.0',
      outputAmount: '2.0',
    })
  })
})

describe('getTradelessQueryKeySegmentFromDerived', () => {
  it('should mirror tradeless key fields from derived swap info', () => {
    const inputAmount = { toExact: (): string => '3' }
    const outputAmount = { toExact: (): string => '4' }
    const derived: DerivedSwapInfo = {
      wrapType: WrapType.Unwrap,
      currencies: {
        input: { currencyId: 'weth' },
        output: { currencyId: 'eth' },
      },
      currencyAmounts: {
        [CurrencyField.INPUT]: inputAmount,
        [CurrencyField.OUTPUT]: outputAmount,
      },
    } as DerivedSwapInfo

    expect(getTradelessQueryKeySegmentFromDerived(derived)).toEqual({
      wrapType: WrapType.Unwrap,
      inputCurrencyId: 'weth',
      outputCurrencyId: 'eth',
      inputAmount: '3',
      outputAmount: '4',
    })
  })
})
