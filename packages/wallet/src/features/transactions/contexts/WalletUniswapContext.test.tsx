import { configureStore, type EnhancedStore, type PreloadedState } from '@reduxjs/toolkit'
import { render, waitFor } from '@testing-library/react-native'
import React, { useEffect, useRef } from 'react'
import { Text } from 'react-native'
import { useUniswapContext } from 'uniswap/src/contexts/UniswapContext'
import { AccountType } from 'uniswap/src/features/accounts/types'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  FeatureFlagClient,
  FeatureFlags,
  getFeatureFlagName,
} from 'uniswap/src/features/gating/flags'
import { StatsigTestProvider } from 'uniswap/src/features/gating/StatsigTestProvider'
import { AppNotificationType } from 'uniswap/src/features/notifications/types'
import {
  initialTransactionSettingsState,
  TransactionSettingKey,
} from 'uniswap/src/features/transactions/components/settings/slice'
import { SAMPLE_SEED_ADDRESS_1 } from 'uniswap/src/test/fixtures/gql/assets/constants'
import { AutoMockedApolloProvider } from 'uniswap/src/test/mocks'
import { CurrencyField } from 'uniswap/src/types/currency'
import { buildCurrencyId } from 'uniswap/src/utils/currencyId'
import type {
  NavigateToSwapFlowArgs,
  WalletNavigationContextState,
} from 'wallet/src/contexts/WalletNavigationContext'
import { WalletNavigationProvider } from 'wallet/src/contexts/WalletNavigationContext'
import { WalletUniswapProvider } from 'wallet/src/features/transactions/contexts/WalletUniswapContext'
import { initialWalletState } from 'wallet/src/features/wallet/slice'
import { SharedWalletProvider } from 'wallet/src/providers/SharedWalletProvider'
import { walletRootReducer, type WalletStateReducersOnly } from 'wallet/src/state/walletReducer'

const BATCH_GATE = getFeatureFlagName(FeatureFlags.BatchedSwaps, FeatureFlagClient.Wallet)
const ENABLE_PERMIT_MISMATCH_GATE = getFeatureFlagName(
  FeatureFlags.EnablePermitMismatchUX,
  FeatureFlagClient.Wallet,
)

const noop = (): void => {}

function createNavigationHandlers(capturedSwap: {
  current: NavigateToSwapFlowArgs[]
}): WalletNavigationContextState {
  return {
    navigateToAccountActivityList: noop,
    navigateToAccountTokenList: noop,
    navigateToBuyOrReceiveWithEmptyWallet: noop,
    navigateToExternalProfile: noop,
    navigateToFiatOnRamp: noop,
    navigateToNftDetails: noop,
    navigateToNftCollection: noop,
    navigateToSwapFlow: (args: NavigateToSwapFlowArgs): void => {
      capturedSwap.current.push(args)
    },
    navigateToTokenDetails: noop,
    navigateToPoolDetails: noop,
    navigateToReceive: noop,
    navigateToSend: noop,
    handleShareNft: noop,
    handleShareToken: noop,
  }
}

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

function createTestStore(
  overrides?: PreloadedState<WalletStateReducersOnly>,
): EnhancedStore<WalletStateReducersOnly> {
  return configureStore({
    reducer: walletRootReducer,
    preloadedState: {
      ...basePreloadedState(),
      ...overrides,
    } as PreloadedState<WalletStateReducersOnly>,
    middleware: (getDefaultMiddleware) => getDefaultMiddleware(),
  })
}

function TestHarness({
  store,
  navigation,
  gateValues,
  children,
}: {
  store: EnhancedStore<WalletStateReducersOnly>
  navigation: WalletNavigationContextState
  gateValues: Record<string, boolean>
  children: React.ReactNode
}): JSX.Element {
  // Inner StatsigTestProvider: this file uses RTL `render` (not wallet test-utils), and each test sets
  // Wallet gate names (e.g. BatchedSwaps) explicitly.
  return (
    <StatsigTestProvider gateValues={gateValues}>
      <AutoMockedApolloProvider>
        <SharedWalletProvider reduxStore={store}>
          <WalletNavigationProvider {...navigation}>
            <WalletUniswapProvider>{children}</WalletUniswapProvider>
          </WalletNavigationProvider>
        </SharedWalletProvider>
      </AutoMockedApolloProvider>
    </StatsigTestProvider>
  )
}

function BatchCapabilityProbe(): JSX.Element {
  const { getCanBatchTransactions } = useUniswapContext()
  const can = getCanBatchTransactions?.(UniverseChainId.Mainnet) ?? false
  return <Text testID="can-batch">{can ? 'yes' : 'no'}</Text>
}

function SwapChainChangeDriver({
  chainId,
  outputChainId,
}: {
  chainId: UniverseChainId
  outputChainId?: UniverseChainId
}): null {
  const { onSwapChainsChanged } = useUniswapContext()
  const fired = useRef(false)
  useEffect(() => {
    if (fired.current) {
      return
    }
    fired.current = true
    onSwapChainsChanged({ chainId, outputChainId })
  }, [chainId, outputChainId, onSwapChainsChanged])
  return null
}

function NavigateSwapDriver({
  inputCurrencyId,
  outputCurrencyId,
}: {
  inputCurrencyId?: string
  outputCurrencyId?: string
}): null {
  const { navigateToSwapFlow } = useUniswapContext()
  const fired = useRef(false)
  useEffect(() => {
    if (fired.current) {
      return
    }
    fired.current = true
    navigateToSwapFlow({ inputCurrencyId, outputCurrencyId })
  }, [inputCurrencyId, outputCurrencyId, navigateToSwapFlow])
  return null
}

function UnsupportedUniswapXDriver(): null {
  const { handleOnPressUniswapXUnsupported } = useUniswapContext()
  const fired = useRef(false)
  useEffect(() => {
    if (fired.current) {
      return
    }
    fired.current = true
    handleOnPressUniswapXUnsupported?.()
  }, [handleOnPressUniswapXUnsupported])
  return null
}

describe('WalletUniswapProvider', () => {
  it('seeds delegation activeChainId from defaultChainId when initially undefined', async () => {
    const store = createTestStore()
    const capturedSwap: { current: NavigateToSwapFlowArgs[] } = { current: [] }
    const navigation = createNavigationHandlers(capturedSwap)

    render(
      <TestHarness
        store={store}
        navigation={navigation}
        gateValues={{ [BATCH_GATE]: false, [ENABLE_PERMIT_MISMATCH_GATE]: false }}
      >
        <Text testID="mount">ok</Text>
      </TestHarness>,
    )

    await waitFor(() => {
      expect(store.getState().delegation.activeChainId).toBe(UniverseChainId.Mainnet)
    })
  })

  it('onSwapChainsChanged sets delegation chain and enqueues a swap network notification', async () => {
    const store = createTestStore()
    const capturedSwap: { current: NavigateToSwapFlowArgs[] } = { current: [] }
    const navigation = createNavigationHandlers(capturedSwap)

    render(
      <TestHarness
        store={store}
        navigation={navigation}
        gateValues={{ [BATCH_GATE]: false, [ENABLE_PERMIT_MISMATCH_GATE]: false }}
      >
        <SwapChainChangeDriver chainId={UniverseChainId.Base} />
      </TestHarness>,
    )

    await waitFor(() => {
      expect(store.getState().delegation.activeChainId).toBe(UniverseChainId.Base)
    })

    const last = store.getState().notifications.notificationQueue.at(-1)
    expect(last?.type).toBe(AppNotificationType.NetworkChanged)
    if (last?.type === AppNotificationType.NetworkChanged) {
      expect(last.chainId).toBe(UniverseChainId.Base)
      expect(last.flow).toBe('swap')
    }
  })

  it('onSwapChainsChanged with distinct output chain enqueues bridge notification', async () => {
    const store = createTestStore()
    const capturedSwap: { current: NavigateToSwapFlowArgs[] } = { current: [] }
    const navigation = createNavigationHandlers(capturedSwap)

    render(
      <TestHarness
        store={store}
        navigation={navigation}
        gateValues={{ [BATCH_GATE]: false, [ENABLE_PERMIT_MISMATCH_GATE]: false }}
      >
        <SwapChainChangeDriver
          chainId={UniverseChainId.Mainnet}
          outputChainId={UniverseChainId.Base}
        />
      </TestHarness>,
    )

    await waitFor(() => {
      expect(store.getState().delegation.activeChainId).toBe(UniverseChainId.Mainnet)
    })

    const last = store.getState().notifications.notificationQueue.at(-1)
    expect(last?.type).toBe(AppNotificationType.NetworkChangedBridge)
    if (last?.type === AppNotificationType.NetworkChangedBridge) {
      expect(last.fromChainId).toBe(UniverseChainId.Mainnet)
      expect(last.toChainId).toBe(UniverseChainId.Base)
    }
  })

  it('navigateToSwapFlow forwards prepareSwapFormState as wallet swap navigation initialState', async () => {
    const store = createTestStore()
    const capturedSwap: { current: NavigateToSwapFlowArgs[] } = { current: [] }
    const navigation = createNavigationHandlers(capturedSwap)
    const inputCurrencyId = buildCurrencyId(
      UniverseChainId.Mainnet,
      '0x0000000000000000000000000000000000000001',
    )
    const outputCurrencyId = buildCurrencyId(
      UniverseChainId.Mainnet,
      '0x0000000000000000000000000000000000000002',
    )

    render(
      <TestHarness
        store={store}
        navigation={navigation}
        gateValues={{ [BATCH_GATE]: false, [ENABLE_PERMIT_MISMATCH_GATE]: false }}
      >
        <NavigateSwapDriver inputCurrencyId={inputCurrencyId} outputCurrencyId={outputCurrencyId} />
      </TestHarness>,
    )

    await waitFor(() => {
      expect(capturedSwap.current.length).toBeGreaterThan(0)
    })

    const arg = capturedSwap.current[0]
    expect(arg && 'initialState' in arg && arg.initialState).toBeDefined()
    if (arg && 'initialState' in arg && arg.initialState) {
      const s = arg.initialState
      expect(s.exactCurrencyField).toBe(CurrencyField.INPUT)
      expect(s[CurrencyField.INPUT]?.address).toBe('0x0000000000000000000000000000000000000001')
      expect(s[CurrencyField.OUTPUT]?.address).toBe('0x0000000000000000000000000000000000000002')
    }
  })

  it('getCanBatchTransactions is true when batched_swaps gate is on, one-click enabled, and chain is batching-capable', async () => {
    const store = createTestStore()
    const capturedSwap: { current: NavigateToSwapFlowArgs[] } = { current: [] }
    const navigation = createNavigationHandlers(capturedSwap)

    const { getByTestId } = render(
      <TestHarness
        store={store}
        navigation={navigation}
        gateValues={{ [BATCH_GATE]: true, [ENABLE_PERMIT_MISMATCH_GATE]: false }}
      >
        <BatchCapabilityProbe />
      </TestHarness>,
    )

    await waitFor(() => {
      expect(getByTestId('can-batch').props.children).toBe('yes')
    })
  })

  it('getCanBatchTransactions is false when batched_swaps gate is off', async () => {
    const store = createTestStore()
    const capturedSwap: { current: NavigateToSwapFlowArgs[] } = { current: [] }
    const navigation = createNavigationHandlers(capturedSwap)

    const { getByTestId } = render(
      <TestHarness
        store={store}
        navigation={navigation}
        gateValues={{ [BATCH_GATE]: false, [ENABLE_PERMIT_MISMATCH_GATE]: false }}
      >
        <BatchCapabilityProbe />
      </TestHarness>,
    )

    await waitFor(() => {
      expect(getByTestId('can-batch').props.children).toBe('no')
    })
  })

  it('getCanBatchTransactions is false when one-click swap is disabled in settings', async () => {
    const store = createTestStore({
      transactionSettings: {
        [TransactionSettingKey.Swap]: {
          ...initialTransactionSettingsState,
          oneClickSwapEnabled: false,
        },
        [TransactionSettingKey.LP]: { ...initialTransactionSettingsState },
      },
    })
    const capturedSwap: { current: NavigateToSwapFlowArgs[] } = { current: [] }
    const navigation = createNavigationHandlers(capturedSwap)

    const { getByTestId } = render(
      <TestHarness
        store={store}
        navigation={navigation}
        gateValues={{ [BATCH_GATE]: true, [ENABLE_PERMIT_MISMATCH_GATE]: false }}
      >
        <BatchCapabilityProbe />
      </TestHarness>,
    )

    await waitFor(() => {
      expect(getByTestId('can-batch').props.children).toBe('no')
    })
  })

  it('handleOnPressUniswapXUnsupported dispatches an error notification', async () => {
    const store = createTestStore()
    const capturedSwap: { current: NavigateToSwapFlowArgs[] } = { current: [] }
    const navigation = createNavigationHandlers(capturedSwap)

    render(
      <TestHarness
        store={store}
        navigation={navigation}
        gateValues={{ [BATCH_GATE]: false, [ENABLE_PERMIT_MISMATCH_GATE]: false }}
      >
        <UnsupportedUniswapXDriver />
      </TestHarness>,
    )

    await waitFor(() => {
      const last = store.getState().notifications.notificationQueue.at(-1)
      expect(last?.type).toBe(AppNotificationType.Error)
    })

    const last = store.getState().notifications.notificationQueue.at(-1)
    if (last?.type === AppNotificationType.Error) {
      expect(last.errorMessage).toContain('UniswapX')
    }
  })
})
