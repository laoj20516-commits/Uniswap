import { Routing } from 'uniswap/src/data/tradingApi/__generated__/index'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  TransactionDetails,
  TransactionStatus,
} from 'uniswap/src/features/transactions/types/transactionDetails'
import {
  approveTransactionInfo,
  extractInputSwapTransactionInfo,
  transactionDetails,
} from 'uniswap/src/test/fixtures/wallet/transactions/fixtures'
import { ONE_HOUR_MS, ONE_MINUTE_MS } from 'utilities/src/time/time'
import {
  MIN_FEEDBACK_REMINDER_MS,
  MIN_PROMPT_REMINDER_MS,
  appRatingStateSelector,
  hasConsecutiveRecentSwapsSelector,
} from 'wallet/src/features/appRating/selectors'
import { signerMnemonicAccount } from 'wallet/src/test/fixtures'
import { createWalletSelectorTestState } from 'wallet/src/test/fixtures/wallet/redux'

const account = signerMnemonicAccount()

const MOCK_DATE_PROMPTED = Date.now()

function createSwapTransaction(overrides: Partial<TransactionDetails> = {}): TransactionDetails {
  return {
    ...transactionDetails(),
    from: account.address,
    routing: Routing.CLASSIC,
    typeInfo: extractInputSwapTransactionInfo(),
    status: TransactionStatus.Success,
    ...overrides,
  }
}

function createApproveTransaction(overrides: Partial<TransactionDetails> = {}): TransactionDetails {
  return {
    ...transactionDetails(),
    from: account.address,
    routing: Routing.CLASSIC,
    typeInfo: approveTransactionInfo(),
    status: TransactionStatus.Success,
    ...overrides,
  }
}

function createTransactionsState(
  txs: Record<string, TransactionDetails>,
): ReturnType<typeof createWalletSelectorTestState>['transactions'] {
  return {
    [account.address]: {
      [UniverseChainId.Mainnet]: txs,
    },
  }
}

const state = createWalletSelectorTestState({
  account,
  wallet: {
    appRatingProvidedMs: MOCK_DATE_PROMPTED,
  },
  transactions: createTransactionsState({
    '0x123': createSwapTransaction({ addedTime: MOCK_DATE_PROMPTED + 1000 }),
    '0x456': createSwapTransaction({ addedTime: MOCK_DATE_PROMPTED + 1000 }),
    '0x890': createApproveTransaction({ addedTime: MOCK_DATE_PROMPTED + 1000 }),
  }),
})

describe('consecutiveSwapsSelector', () => {
  it('returns false for empty state', () => {
    const isConsecutiveSwaps = hasConsecutiveRecentSwapsSelector(
      createWalletSelectorTestState({
        account,
        wallet: state.wallet,
        transactions: {},
      }),
    )

    expect(isConsecutiveSwaps).toBeFalsy()
  })

  it('returns false when no new swaps since prompt', () => {
    const condition = hasConsecutiveRecentSwapsSelector(
      createWalletSelectorTestState({
        account,
        wallet: {
          ...state.wallet,
          appRatingPromptedMs: MOCK_DATE_PROMPTED + 2000,
        },
        transactions: state.transactions,
      }),
    )

    expect(condition).toBeFalsy()
  })

  it('returns false when last swaps contain failure', () => {
    const isConsecutiveSwaps = hasConsecutiveRecentSwapsSelector(
      createWalletSelectorTestState({
        account,
        wallet: state.wallet,
        transactions: createTransactionsState({
          '0x123': createSwapTransaction({ addedTime: MOCK_DATE_PROMPTED }),
          '0x456': createSwapTransaction({ addedTime: MOCK_DATE_PROMPTED + 500 }),
          '0x890': createSwapTransaction({
            addedTime: MOCK_DATE_PROMPTED + 1000,
            status: TransactionStatus.Failed,
          }),
        }),
      }),
    )

    expect(isConsecutiveSwaps).toBeFalsy()
  })

  it('returns false for consecutive success, but not swap type', () => {
    const isConsecutiveSwaps = hasConsecutiveRecentSwapsSelector(
      createWalletSelectorTestState({
        account,
        wallet: state.wallet,
        transactions: createTransactionsState({
          '0x123': createSwapTransaction({ addedTime: MOCK_DATE_PROMPTED + 1000 }),
          '0x890': createApproveTransaction({ addedTime: MOCK_DATE_PROMPTED + 1000 }),
        }),
      }),
    )

    expect(isConsecutiveSwaps).toBeFalsy()
  })

  it('returns false when last swap was done over a min ago', () => {
    const isConsecutiveSwaps = hasConsecutiveRecentSwapsSelector(
      createWalletSelectorTestState({
        account,
        wallet: state.wallet,
        transactions: createTransactionsState({
          '0x123': createSwapTransaction({ addedTime: MOCK_DATE_PROMPTED - ONE_HOUR_MS }),
          '0x456': createSwapTransaction({ addedTime: MOCK_DATE_PROMPTED - 2 * ONE_MINUTE_MS }),
        }),
      }),
    )

    expect(isConsecutiveSwaps).toBeFalsy()
  })

  it('returns true for consecutive swaps', () => {
    const isConsecutiveSwaps = hasConsecutiveRecentSwapsSelector(state)

    expect(isConsecutiveSwaps).toBeTruthy()
  })
})

describe('appRatingStateSelector', () => {
  beforeEach(() => {
    jest.spyOn(Date, 'now').mockImplementation(() => MOCK_DATE_PROMPTED)
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('returns correct state when never prompted before', () => {
    const baseState = createWalletSelectorTestState({
      account,
      wallet: {
        appRatingProvidedMs: undefined,
        appRatingPromptedMs: undefined,
        appRatingFeedbackProvidedMs: undefined,
      },
      transactions: state.transactions,
    })

    const result = appRatingStateSelector(baseState)

    expect(result).toEqual({
      appRatingPromptedMs: undefined,
      appRatingProvidedMs: undefined,
      consecutiveSwapsCondition: true,
      shouldPrompt: true,
    })
  })

  it('returns shouldPrompt false when consecutive swaps condition is false', () => {
    const baseState = createWalletSelectorTestState({
      account,
      wallet: {
        appRatingProvidedMs: undefined,
        appRatingPromptedMs: undefined,
        appRatingFeedbackProvidedMs: undefined,
      },
      transactions: {},
    })

    const result = appRatingStateSelector(baseState)

    expect(result).toEqual({
      appRatingPromptedMs: undefined,
      appRatingProvidedMs: undefined,
      consecutiveSwapsCondition: false,
      shouldPrompt: false,
    })
  })

  it('returns shouldPrompt true when enough time passed since last prompt', () => {
    const lastPromptTime = MOCK_DATE_PROMPTED - MIN_PROMPT_REMINDER_MS - ONE_HOUR_MS
    const baseState = createWalletSelectorTestState({
      account,
      wallet: {
        appRatingProvidedMs: undefined,
        appRatingPromptedMs: lastPromptTime,
        appRatingFeedbackProvidedMs: undefined,
      },
      transactions: state.transactions,
    })

    const result = appRatingStateSelector(baseState)

    expect(result).toEqual({
      appRatingPromptedMs: lastPromptTime,
      appRatingProvidedMs: undefined,
      consecutiveSwapsCondition: true,
      shouldPrompt: true,
    })
  })

  it('returns shouldPrompt false when not enough time passed since last prompt', () => {
    const lastPromptTime = MOCK_DATE_PROMPTED - MIN_PROMPT_REMINDER_MS + ONE_HOUR_MS
    const baseState = createWalletSelectorTestState({
      account,
      wallet: {
        appRatingProvidedMs: undefined,
        appRatingPromptedMs: lastPromptTime,
        appRatingFeedbackProvidedMs: undefined,
      },
      transactions: state.transactions,
    })

    const result = appRatingStateSelector(baseState)

    expect(result).toEqual({
      appRatingPromptedMs: lastPromptTime,
      appRatingProvidedMs: undefined,
      consecutiveSwapsCondition: true,
      shouldPrompt: false,
    })
  })

  it('returns shouldPrompt true when enough time passed since last feedback', () => {
    const lastFeedbackTime = MOCK_DATE_PROMPTED - MIN_FEEDBACK_REMINDER_MS - ONE_HOUR_MS
    const baseState = createWalletSelectorTestState({
      account,
      wallet: {
        appRatingProvidedMs: undefined,
        appRatingPromptedMs: undefined,
        appRatingFeedbackProvidedMs: lastFeedbackTime,
      },
      transactions: state.transactions,
    })

    const result = appRatingStateSelector(baseState)

    expect(result).toEqual({
      appRatingPromptedMs: undefined,
      appRatingProvidedMs: undefined,
      consecutiveSwapsCondition: true,
      shouldPrompt: true,
    })
  })

  it('returns shouldPrompt false when not enough time passed since last feedback', () => {
    const lastPromptTime = MOCK_DATE_PROMPTED - MIN_PROMPT_REMINDER_MS - ONE_HOUR_MS
    const lastFeedbackTime = MOCK_DATE_PROMPTED - MIN_FEEDBACK_REMINDER_MS + ONE_HOUR_MS
    const baseState = createWalletSelectorTestState({
      account,
      wallet: {
        appRatingProvidedMs: undefined,
        appRatingPromptedMs: lastPromptTime,
        appRatingFeedbackProvidedMs: lastFeedbackTime,
      },
      transactions: state.transactions,
    })

    const result = appRatingStateSelector(baseState)

    expect(result).toEqual({
      appRatingPromptedMs: lastPromptTime,
      appRatingProvidedMs: undefined,
      consecutiveSwapsCondition: true,
      shouldPrompt: false,
    })
  })
})
