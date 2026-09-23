import { configureStore, type EnhancedStore, type PreloadedState } from '@reduxjs/toolkit'
import { renderHook, type RenderHookResult } from '@testing-library/react-native'
import { type PropsWithChildren } from 'react'
import { AccountType } from 'uniswap/src/features/accounts/types'
import { StatsigTestProvider } from 'uniswap/src/features/gating/StatsigTestProvider'
import {
  initialTransactionSettingsState,
  TransactionSettingKey,
} from 'uniswap/src/features/transactions/components/settings/slice'
import { flushMockedApolloMacrotasks } from 'uniswap/src/test/apolloMockFlush'
import { SAMPLE_SEED_ADDRESS_1 } from 'uniswap/src/test/fixtures/gql/assets/constants'
import { flushAsyncQueryUpdates } from 'uniswap/src/test/flushAsyncQueryUpdates'
import { AutoMockedApolloProvider } from 'uniswap/src/test/mocks'
import type { WalletNavigationContextState } from 'wallet/src/contexts/WalletNavigationContext'
import { WalletNavigationProvider } from 'wallet/src/contexts/WalletNavigationContext'
import { WalletUniswapProvider } from 'wallet/src/features/transactions/contexts/WalletUniswapContext'
import { initialWalletState } from 'wallet/src/features/wallet/slice'
import { SharedWalletProvider } from 'wallet/src/providers/SharedWalletProvider'
import { walletRootReducer, type WalletStateReducersOnly } from 'wallet/src/state/walletReducer'

const noop = (): void => undefined

export const mockSwapNavigation: WalletNavigationContextState = {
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

export function createSwapHookTestStore(): EnhancedStore<WalletStateReducersOnly> {
  const address = SAMPLE_SEED_ADDRESS_1 as Address
  const preloadedState: PreloadedState<WalletStateReducersOnly> = {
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

  return configureStore({
    reducer: walletRootReducer,
    preloadedState,
    middleware: (getDefaultMiddleware) => getDefaultMiddleware(),
  })
}

export function createWalletUniswapHookWrapper(store: EnhancedStore<WalletStateReducersOnly>) {
  return function WalletUniswapHookWrapper({ children }: PropsWithChildren): JSX.Element {
    return (
      <StatsigTestProvider gateValues={{}}>
        <AutoMockedApolloProvider>
          <SharedWalletProvider reduxStore={store}>
            <WalletNavigationProvider {...mockSwapNavigation}>
              <WalletUniswapProvider>{children}</WalletUniswapProvider>
            </WalletNavigationProvider>
          </SharedWalletProvider>
        </AutoMockedApolloProvider>
      </StatsigTestProvider>
    )
  }
}

/** Lets TanStack Query + Apollo SchemaLink deferred updates settle inside `act`. */
export async function flushSwapHookAsyncUpdates(): Promise<void> {
  await flushAsyncQueryUpdates()
  await flushMockedApolloMacrotasks()
}

/** Mounts the production wallet swap provider tree, then flushes Apollo / RQ async updates. */
export async function renderSwapHookAndFlush<R>(
  hook: () => R,
  store: EnhancedStore<WalletStateReducersOnly> = createSwapHookTestStore(),
): Promise<RenderHookResult<R, unknown>> {
  const result = renderHook(hook, { wrapper: createWalletUniswapHookWrapper(store) })
  await flushSwapHookAsyncUpdates()
  return result
}

/** Re-render after portfolio balances (and other provider async work) have settled. */
export async function rerenderSwapHookAndFlush<R>(
  rerender: RenderHookResult<R, unknown>['rerender'],
): Promise<void> {
  rerender({})
  await flushSwapHookAsyncUpdates()
}
