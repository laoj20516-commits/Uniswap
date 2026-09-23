import { AccountType } from 'uniswap/src/features/accounts/types'
import { TransactionScreen } from 'uniswap/src/features/transactions/components/TransactionModal/TransactionModalContext'
import { createPrepareSwap } from 'uniswap/src/features/transactions/swap/services/prepareSwapService'
import { WarningService } from 'uniswap/src/features/transactions/swap/services/warningService'
import { CurrencyField } from 'uniswap/src/types/currency'

describe('createPrepareSwap', () => {
  it('proceeds to review for wrap on interface instead of executing wrap from the form', () => {
    const setScreen = jest.fn()
    const updateSwapForm = jest.fn()
    const warningService: WarningService = {
      getSkipBridgingWarning: () => true,
      getSkipMaxTransferWarning: () => true,
      getSkipTokenProtectionWarning: () => true,
      setSkipBridgingWarning: jest.fn(),
      setSkipMaxTransferWarning: jest.fn(),
      setSkipTokenProtectionWarning: jest.fn(),
      reset: jest.fn(),
    }

    const prepareSwap = createPrepareSwap({
      activeAccount: { type: AccountType.SignerMnemonic } as never,
      isViewOnlyWallet: false,
      currencies: { [CurrencyField.INPUT]: {}, [CurrencyField.OUTPUT]: {} } as never,
      exactAmountToken: '1',
      exactCurrencyField: CurrencyField.INPUT,
      chainId: 1,
      needsTokenProtectionWarning: false,
      needsBridgingWarning: false,
      needsLowNativeBalanceWarning: false,
      handleShowViewOnlyModal: jest.fn(),
      handleShowTokenWarningModal: jest.fn(),
      handleShowBridgingWarningModal: jest.fn(),
      handleShowMaxNativeTransferModal: jest.fn(),
      updateSwapForm,
      setScreen,
      warningService,
      isInterfaceWrap: false,
    })

    prepareSwap()

    expect(setScreen).toHaveBeenCalledWith(TransactionScreen.Review)
    expect(updateSwapForm).toHaveBeenCalledWith(
      expect.objectContaining({ txId: expect.any(String) }),
    )
  })
})
