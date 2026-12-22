import type { PreloadedState } from '@reduxjs/toolkit'
import React from 'react'
import { AccountType } from 'uniswap/src/features/accounts/types'
import {
  FeatureFlagClient,
  FeatureFlags,
  getFeatureFlagName,
} from 'uniswap/src/features/gating/flags'
import { StatsigTestProvider } from 'uniswap/src/features/gating/StatsigTestProvider'
import {
  initialTransactionSettingsState,
  TransactionSettingKey,
} from 'uniswap/src/features/transactions/components/settings/slice'
import {
  SwapFormContextProvider,
  type SwapFormState,
} from 'uniswap/src/features/transactions/swap/contexts/SwapFormContext'
import { OneClickSwap } from 'uniswap/src/features/transactions/swap/form/header/SwapFormSettings/settingsConfigurations/OneClickSwap/OneClickSwap'
import type { SwapFlowProps } from 'uniswap/src/features/transactions/swap/SwapFlow'
import { SAMPLE_SEED_ADDRESS_1 } from 'uniswap/src/test/fixtures/gql/assets/constants'
import { CurrencyField } from 'uniswap/src/types/currency'
import type { WalletNavigationContextState } from 'wallet/src/contexts/WalletNavigationContext'
import { WalletNavigationProvider } from 'wallet/src/contexts/WalletNavigationContext'
import { WalletUniswapProvider } from 'wallet/src/features/transactions/contexts/WalletUniswapContext'
import { WALLET_SWAP_BASE_SETTINGS } from 'wallet/src/features/transactions/swap/useWalletSwapSettings'
import { WalletSwapFlow } from 'wallet/src/features/transactions/swap/WalletSwapFlow'
import { initialWalletState } from 'wallet/src/features/wallet/slice'
import { type WalletStateReducersOnly } from 'wallet/src/state/walletReducer'
import { renderWithProviders, renderWithProvidersAndFlush } from 'wallet/src/test/render'

const BATCHED_SWAPS_GATE = getFeatureFlagName(FeatureFlags.BatchedSwaps, FeatureFlagClient.Wallet)

const noop = (): void => undefined

const mockNavigation: WalletNavigationContextState = {
  navigateToAccountActivityList: noop,
  navigateToAccountTokenList: noop,
  navigateToBuyOrReceiveWithEmptyWallet: noop,
  navigateToExternalProfile: noop,
  navigateToFiatOnRamp: noop,
  navigateToNftDetails: noop,
  navigateToNftCollection: noop,
  navigateToSwapFlow: noop,
  navigateToTokenDetails: noop,
  navigateToPoolDetails: noop,
  navigateToReceive: noop,
  navigateToSend: noop,
  handleShareNft: noop,
  handleShareToken: noop,
}

jest.mock('utilities/src/logger/contextEnhancer', () =>
  jest.requireActual('utilities/src/logger/contextEnhancer.native'),
)

let lastSwapFlowProps: SwapFlowProps | undefined
const capturedSwapFormProviderProps: Array<React.ComponentProps<typeof SwapFormContextProvider>> =
  []

jest.mock('uniswap/src/features/transactions/swap/contexts/SwapFormContext', () => {
  const actual = jest.requireActual<
    typeof import('uniswap/src/features/transactions/swap/contexts/SwapFormContext')
  >('uniswap/src/features/transactions/swap/contexts/SwapFormContext')
  return {
    ...actual,
    SwapFormContextProvider: (
      props: React.ComponentProps<typeof SwapFormContextProvider>,
    ): JSX.Element => {
      capturedSwapFormProviderProps.push(props)
      return <actual.SwapFormContextProvider {...props} />
    },
  }
})

jest.mock('uniswap/src/features/transactions/swap/SwapFlow', () => ({
  SwapFlow: (props: SwapFlowProps): null => {
    lastSwapFlowProps = props
    return null
  },
  __esModule: true,
}))

function basePreloadedState(): PreloadedState<WalletStateReducersOnly> {
  const address = SAMPLE_SEED_ADDRESS_1 as Address
  return {
    wallet: {
      ...initialWalletState,
      accounts: {
        [address]: {
          type: AccountType.Readonly,
          address,
          timeImportedMs: 0,
          pushNotificationsEnabled: false,
        },
      },
      activeAccountAddress: address,
    },
    delegation: { delegations: {}, activeChainId: undefined },
    transactionSettings: {
      [TransactionSettingKey.Swap]: { ...initialTransactionSettingsState },
      [TransactionSettingKey.LP]: { ...initialTransactionSettingsState },
    },
  }
}

function walletSwapFlowTree(
  ui: React.ReactElement,
  gateValues: Record<string, boolean> = { [BATCHED_SWAPS_GATE]: false },
): React.ReactElement {
  return (
    <StatsigTestProvider gateValues={gateValues}>
      <WalletNavigationProvider {...mockNavigation}>
        <WalletUniswapProvider>{ui}</WalletUniswapProvider>
      </WalletNavigationProvider>
    </StatsigTestProvider>
  )
}

async function renderWalletSwapFlow(
  ui: React.ReactElement,
): Promise<ReturnType<typeof renderWithProviders>> {
  return renderWithProvidersAndFlush(walletSwapFlowTree(ui), {
    preloadedState: basePreloadedState(),
  })
}

afterEach(() => {
  lastSwapFlowProps = undefined
  capturedSwapFormProviderProps.length = 0
})

describe(WalletSwapFlow, () => {
  it('should wire base swap settings and wallet execution callbacks into SwapFlow', async () => {
    const onClose = jest.fn()
    const onSubmitSwap = jest.fn().mockResolvedValue(undefined)

    await renderWalletSwapFlow(
      <WalletSwapFlow walletNeedsRestore={false} onClose={onClose} onSubmitSwap={onSubmitSwap} />,
    )

    expect(lastSwapFlowProps).toBeDefined()

    expect(lastSwapFlowProps!.settings).toBe(WALLET_SWAP_BASE_SETTINGS)
    expect(lastSwapFlowProps!.onClose).toBe(onClose)
    expect(lastSwapFlowProps!.onSubmitSwap).toBe(onSubmitSwap)

    const createSwapExecutionCallbacks = lastSwapFlowProps!.createSwapExecutionCallbacks
    expect(createSwapExecutionCallbacks).toBeDefined()
    const executionCallbacks = createSwapExecutionCallbacks!()
    expect(typeof executionCallbacks.swapCallback).toBe('function')
    expect(typeof executionCallbacks.wrapCallback).toBe('function')
  })

  it('should include OneClickSwap in settings when BatchedSwaps is enabled', async () => {
    await renderWithProvidersAndFlush(
      walletSwapFlowTree(<WalletSwapFlow walletNeedsRestore={false} onClose={jest.fn()} />, {
        [BATCHED_SWAPS_GATE]: true,
      }),
      {
        preloadedState: basePreloadedState(),
      },
    )

    expect(lastSwapFlowProps?.settings).toContain(OneClickSwap)
  })

  it('should forward prefilledState and map hideHeader to SwapFormContextProvider hideSettings', async () => {
    const prefilledState = {
      exactCurrencyField: CurrencyField.OUTPUT,
      hideFooter: true,
      hideSettings: true,
    } as SwapFormState

    await renderWalletSwapFlow(
      <WalletSwapFlow
        hideHeader
        hideFooter
        walletNeedsRestore={false}
        prefilledState={prefilledState}
        onClose={jest.fn()}
      />,
    )

    expect(capturedSwapFormProviderProps.length).toBeGreaterThan(0)

    const swapFormProps = capturedSwapFormProviderProps.at(-1)
    expect(swapFormProps?.prefilledState).toBe(prefilledState)
    expect(swapFormProps?.hideSettings).toBe(true)
    expect(swapFormProps?.hideFooter).toBe(true)
    expect(lastSwapFlowProps?.prefilledState).toBe(prefilledState)
  })
})
