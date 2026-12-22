import { Routing } from 'uniswap/src/data/tradingApi/__generated__/index'
import { AccountType } from 'uniswap/src/features/accounts/types'
import { createExecuteSwapService } from 'uniswap/src/features/transactions/swap/services/executeSwapService'
import { WrapType } from 'uniswap/src/features/transactions/types/wrap'
import { CurrencyField } from 'uniswap/src/types/currency'

describe('createExecuteSwapService', () => {
  it('routes wrap through wrapCallback instead of swapCallback', () => {
    const wrapCallback = jest.fn()
    const swapCallback = jest.fn()
    const inputCurrencyAmount = { currency: { symbol: 'ETH' } }
    const txRequest = { to: '0x0', data: '0x', value: '0x0', chainId: 1 }

    const service = createExecuteSwapService({
      getAccount: () => ({ type: AccountType.SignerMnemonic } as never),
      getSwapTxContext: () =>
        ({
          routing: Routing.CLASSIC,
          txRequests: [txRequest],
          gasFeeEstimation: { wrapEstimates: undefined },
        } as never),
      getDerivedSwapInfo: () =>
        ({
          wrapType: WrapType.Wrap,
          txId: 'tx-1',
          currencyAmounts: { [CurrencyField.INPUT]: inputCurrencyAmount },
          currencyAmountsUSDValue: {},
        } as never),
      getTxSettings: () => ({}),
      getPresetInfo: () => ({ presetPercentage: undefined, preselectAsset: undefined }),
      onSuccess: jest.fn(),
      onFailure: jest.fn(),
      onPending: jest.fn(),
      setCurrentStep: jest.fn(),
      setSteps: jest.fn(),
      swapCallback,
      wrapCallback,
    })

    service.executeSwap()

    expect(wrapCallback).toHaveBeenCalledWith(
      expect.objectContaining({
        inputCurrencyAmount,
        txRequest,
        txId: 'tx-1',
        wrapType: WrapType.Wrap,
      }),
    )
    expect(swapCallback).not.toHaveBeenCalled()
  })

  it('calls onFailure when swap tx context is invalid instead of no-op', () => {
    const onFailure = jest.fn()
    const swapCallback = jest.fn()

    const service = createExecuteSwapService({
      getAccount: () => ({ type: AccountType.SignerMnemonic, address: '0x1' } as never),
      getSwapTxContext: () =>
        ({
          routing: Routing.CLASSIC,
          gasFee: { value: undefined, error: new Error('gas'), isLoading: false },
          trade: {},
        } as never),
      getDerivedSwapInfo: () =>
        ({
          wrapType: WrapType.NotApplicable,
          txId: 'tx-1',
          currencyAmounts: {},
          currencyAmountsUSDValue: {},
        } as never),
      getTxSettings: () => ({}),
      getPresetInfo: () => ({ presetPercentage: undefined, preselectAsset: undefined }),
      onSuccess: jest.fn(),
      onFailure,
      onPending: jest.fn(),
      setCurrentStep: jest.fn(),
      setSteps: jest.fn(),
      swapCallback,
      wrapCallback: jest.fn(),
    })

    service.executeSwap()

    expect(onFailure).toHaveBeenCalledWith(expect.any(Error))
    expect(swapCallback).not.toHaveBeenCalled()
  })
})
