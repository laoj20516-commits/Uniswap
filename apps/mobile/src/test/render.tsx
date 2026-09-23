import { NavigationContainer } from '@react-navigation/native'
import type { EnhancedStore, PreloadedState } from '@reduxjs/toolkit'
import { configureStore } from '@reduxjs/toolkit'
import {
  render as RNRender,
  renderHook as RNRenderHook,
  RenderHookOptions,
  RenderHookResult,
  RenderOptions,
  RenderResult,
} from '@testing-library/react-native'
import React, { PropsWithChildren } from 'react'
import { I18nextProvider } from 'react-i18next'
import type { MobileState } from 'src/app/mobileReducer'
import { MobileWalletNavigationProvider } from 'src/app/MobileWalletNavigationProvider'
import { navigationRef } from 'src/app/navigation/navigationRef'
import { store as appStore, persistedReducer } from 'src/app/store'
import { BlankUrlProvider } from 'uniswap/src/contexts/UrlContext'
import { Resolvers } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { fiatOnRampAggregatorApi } from 'uniswap/src/features/fiatOnRamp/api'
import { StatsigTestProvider } from 'uniswap/src/features/gating/StatsigTestProvider'
import { SwapFormContextProvider } from 'uniswap/src/features/transactions/swap/contexts/SwapFormContext'
import i18n from 'uniswap/src/i18n'
import { AutoMockedApolloProvider } from 'uniswap/src/test/mocks'
import { TestUniswapProvider } from 'uniswap/src/test/TestUniswapProvider'
import { SharedWalletProvider } from 'wallet/src/providers/SharedWalletProvider'

type AppStore = typeof appStore

// This type extends the default options for render from RTL, as well
// as allows the user to specify other things such as initialState, store.
type ExtendedRenderOptions = RenderOptions & {
  resolvers?: Resolvers
  preloadedState?: PreloadedState<MobileState>
  store?: AppStore
  /**
   * Bootstrap gates for real `useGateValue` / feature-flag hooks (in-memory client, no network).
   * Same idea as `apps/web` `render(..., { statsigGateValues })` — do not nest a second Statsig root.
   */
  statsigGateValues?: Record<string, boolean>
}

/**
 *
 * @param ui Component to render
 * @param resolvers Custom resolvers that override the default ones
 * @param preloadedState and store
 * @returns `ui` wrapped with providers
 */
export function renderWithProviders(
  ui: React.ReactElement,
  {
    resolvers,
    preloadedState = {},
    statsigGateValues,
    // Automatically create a store instance if no store was passed in
    store = configureStore({
      reducer: persistedReducer,
      preloadedState,
      middleware: (getDefaultMiddleware) =>
        getDefaultMiddleware().concat(fiatOnRampAggregatorApi.middleware),
    }),
    ...renderOptions
  }: ExtendedRenderOptions = {},
): RenderResult & {
  store: EnhancedStore
} {
  function Wrapper({ children }: PropsWithChildren<unknown>): JSX.Element {
    // Statsig outside I18n/Redux matches `App.tsx` (`StatsigProviderWrapper` → … → `I18nextProvider` → `SharedWalletProvider`).
    // `TestUniswapProvider` stands in for production `WalletUniswapProvider` so swap/gas hooks that call
    // `useUniswapContext` resolve without wiring full wallet signers/navigation (same as packages/uniswap tests).
    return (
      <StatsigTestProvider gateValues={statsigGateValues ?? {}}>
        <I18nextProvider i18n={i18n}>
          <SharedWalletProvider reduxStore={store}>
            <AutoMockedApolloProvider resolvers={resolvers}>
              <BlankUrlProvider>
                <NavigationContainer ref={navigationRef}>
                  <MobileWalletNavigationProvider>
                    <TestUniswapProvider>{children}</TestUniswapProvider>
                  </MobileWalletNavigationProvider>
                </NavigationContainer>
              </BlankUrlProvider>
            </AutoMockedApolloProvider>
          </SharedWalletProvider>
        </I18nextProvider>
      </StatsigTestProvider>
    )
  }

  // Return an object with the store and all of RTL's query functions
  return { store, ...RNRender(ui, { wrapper: Wrapper, ...renderOptions }) }
}

// This type extends the default options for render from RTL, as well
// as allows the user to specify other things such as initialState, store.
type ExtendedRenderHookOptions<P> = RenderHookOptions<P> & {
  resolvers?: Resolvers
  preloadedState?: PreloadedState<MobileState>
  store?: AppStore
  statsigGateValues?: Record<string, boolean>
  withSwapFormProvider?: boolean
}

type RenderHookWithProvidersResult<R, P = undefined> = Omit<RenderHookResult<R, P>, 'rerender'> & {
  store: EnhancedStore
  rerender: (args?: P) => void
}

// Don't require hookOptions if hook doesn't take any arguments
export function renderHookWithProviders<R>(
  hook: () => R,
  hookOptions?: ExtendedRenderHookOptions<undefined>,
): RenderHookWithProvidersResult<R>

// Require hookOptions if hook takes arguments
export function renderHookWithProviders<R, P>(
  hook: (args: P) => R,
  hookOptions: ExtendedRenderHookOptions<P>,
): RenderHookWithProvidersResult<R, P>

/**
 *
 * @param hook Hook to render
 * @param resolvers Custom resolvers that override the default ones
 * @param preloadedState and store
 * @returns `hook` wrapped with providers
 */
export function renderHookWithProviders<P, R>(
  hook: (args: P) => R,
  hookOptions?: ExtendedRenderHookOptions<P>,
): RenderHookWithProvidersResult<R, P> {
  const {
    resolvers,
    preloadedState = {},
    statsigGateValues,
    // Automatically create a store instance if no store was passed in
    store = configureStore({
      reducer: persistedReducer,
      preloadedState,
      middleware: (getDefaultMiddleware) =>
        getDefaultMiddleware().concat(fiatOnRampAggregatorApi.middleware),
    }),
    ...renderOptions
  } = (hookOptions ?? {}) as ExtendedRenderHookOptions<P>

  const { withSwapFormProvider = false } = (hookOptions ?? {}) as ExtendedRenderHookOptions<P>

  function Wrapper({ children }: PropsWithChildren<unknown>): JSX.Element {
    // `SwapFormContextProvider` → `useDerivedSwapInfo` / gas helpers need `useUniswapContext`.
    // Production mounts `WalletUniswapProvider` under navigation; tests use the shared minimal stand-in
    // *outside* the swap form (same order as `packages/uniswap` `renderHookWithProviders`).
    const content = withSwapFormProvider ? (
      <SwapFormContextProvider>{children}</SwapFormContextProvider>
    ) : (
      children
    )
    return (
      <StatsigTestProvider gateValues={statsigGateValues ?? {}}>
        <I18nextProvider i18n={i18n}>
          <SharedWalletProvider reduxStore={store}>
            <AutoMockedApolloProvider resolvers={resolvers}>
              <BlankUrlProvider>
                <NavigationContainer ref={navigationRef}>
                  <MobileWalletNavigationProvider>
                    <TestUniswapProvider>{content}</TestUniswapProvider>
                  </MobileWalletNavigationProvider>
                </NavigationContainer>
              </BlankUrlProvider>
            </AutoMockedApolloProvider>
          </SharedWalletProvider>
        </I18nextProvider>
      </StatsigTestProvider>
    )
  }

  const options: RenderHookOptions<P> = {
    wrapper: Wrapper,
    ...(renderOptions as RenderHookOptions<P>),
  }

  const { rerender, ...rest } = RNRenderHook<R, P>((args: P) => hook(args), options)

  // Return an object with the store and all of RTL's query functions
  return {
    store,
    rerender: rerender as (args?: P) => void,
    ...rest,
  }
}
