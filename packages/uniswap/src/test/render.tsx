/* eslint-disable @typescript-eslint/no-explicit-any */
import { InMemoryCache } from '@apollo/client'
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
import { ParsedQs } from 'qs'
import { type PropsWithChildren, type ReactElement } from 'react'
import { Provider as ReduxProvider } from 'react-redux'
// Import Tamagui from `tamagui`, not `ui/src`. The `ui/src` barrel re-exports Unicon → `@shopify/react-native-skia`
// (ESM in node_modules); Jest does not transform it → "Cannot use import statement outside a module".
import { TamaguiProvider as OGTamaguiProvider, type TamaguiProviderProps } from 'tamagui'
import { config } from 'ui/src/tamagui.config'
import { UrlContext } from 'uniswap/src/contexts/UrlContext'
import { SharedPersistQueryClientProvider } from 'uniswap/src/data/apiClients/SharedPersistQueryClientProvider'
import 'uniswap/src/i18n'
import type { Resolvers } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniswapState, uniswapReducer } from 'uniswap/src/state/uniswapReducer'
import { flushAsyncQueryUpdates } from 'uniswap/src/test/flushAsyncQueryUpdates'
import { AutoMockedApolloProvider } from 'uniswap/src/test/mocks'
import { TestUniswapProvider } from 'uniswap/src/test/TestUniswapProvider'

// This type extends the default options for render from RTL, as well
// as allows the user to specify other things such as initialState, store.
type ExtendedRenderOptions = RenderOptions & {
  cache?: InMemoryCache
  /** Shallow-merged with default schema mocks inside {@link AutoMockedApolloProvider} (`mergeResolvers`). */
  resolvers?: Partial<Resolvers>
  preloadedState?: PreloadedState<UniswapState>
  store?: EnhancedStore<UniswapState>
}

/**
 *
 * @param ui Component to render
 * @param resolvers Custom resolvers that override the default ones
 * @param preloadedState and store
 * @returns `ui` wrapped with providers
 */
export function renderWithProviders(
  ui: ReactElement,
  {
    cache,
    resolvers,
    preloadedState = {},
    // Automatically create a store instance if no store was passed in
    store = configureStore({
      reducer: uniswapReducer,
      preloadedState,
      middleware: (getDefaultMiddleware) => getDefaultMiddleware(),
    }),
    ...renderOptions
  }: ExtendedRenderOptions = {},
): RenderResult & {
  store: EnhancedStore
} {
  function Wrapper({ children }: PropsWithChildren<unknown>): JSX.Element {
    return (
      <AutoMockedApolloProvider cache={cache} resolvers={resolvers}>
        <ReduxProvider store={store}>
          <SharedUniswapProvider>{children}</SharedUniswapProvider>
        </ReduxProvider>
      </AutoMockedApolloProvider>
    )
  }

  // Return an object with the store and all of RTL's query functions
  return { store, ...RNRender(ui, { wrapper: Wrapper, ...renderOptions }) }
}

/**
 * Same as {@link renderWithProviders}, then {@link flushAsyncQueryUpdates} so Apollo / React Query /
 * Tamagui async work settles before assertions (mirrors `apps/web` `renderAndFlush` +
 * `flushProviderAsyncState`).
 */
export async function renderWithProvidersAndFlush(
  ui: ReactElement,
  options?: ExtendedRenderOptions,
): Promise<ReturnType<typeof renderWithProviders>> {
  const result = renderWithProviders(ui, options)
  await flushAsyncQueryUpdates()
  return result
}

// This type extends the default options for render from RTL, as well
// as allows the user to specify other things such as initialState, store.
type ExtendedRenderHookOptions<P> = RenderHookOptions<P> & {
  cache?: InMemoryCache
  resolvers?: Partial<Resolvers>
  preloadedState?: PreloadedState<UniswapState>
  store?: EnhancedStore<UniswapState>
}

type RenderHookWithProvidersResult<R, P extends any[] | undefined = undefined> = Omit<
  RenderHookResult<R, P>,
  'rerender'
> & {
  store: EnhancedStore
  rerender: P extends any[] ? (args: P) => void : () => void
}

// Don't require hookOptions if hook doesn't take any arguments
export function renderHookWithProviders<R>(
  hook: () => R,
  hookOptions?: ExtendedRenderHookOptions<undefined>,
): RenderHookWithProvidersResult<R>

// Require hookOptions if hook takes arguments
export function renderHookWithProviders<R, P extends any[]>(
  hook: (...args: P) => R,
  hookOptions: ExtendedRenderHookOptions<P>,
): RenderHookWithProvidersResult<R, P>

/**
 *
 * @param hook Hook to render
 * @param resolvers Custom resolvers that override the default ones
 * @param preloadedState and store
 * @returns `hook` wrapped with providers
 */
export function renderHookWithProviders<P extends any[], R>(
  hook: (...args: P) => R,
  hookOptions?: ExtendedRenderHookOptions<P>,
): RenderHookWithProvidersResult<R, P> {
  const {
    cache,
    resolvers,
    preloadedState = {},
    // Automatically create a store instance if no store was passed in
    store = configureStore({
      reducer: uniswapReducer,
      preloadedState,
      middleware: (getDefaultMiddleware) => getDefaultMiddleware(),
    }),
    ...renderOptions
  } = (hookOptions ?? {}) as ExtendedRenderHookOptions<P>

  function Wrapper({ children }: PropsWithChildren<unknown>): JSX.Element {
    return (
      <AutoMockedApolloProvider cache={cache} resolvers={resolvers}>
        <ReduxProvider store={store}>
          <TestUniswapProvider>
            <SharedUniswapProvider>{children}</SharedUniswapProvider>
          </TestUniswapProvider>
        </ReduxProvider>
      </AutoMockedApolloProvider>
    )
  }

  const options: RenderHookOptions<P> = {
    wrapper: Wrapper,
    ...(renderOptions as RenderHookOptions<P>),
  }

  const { rerender, ...rest } = RNRenderHook<R, P>((args: P) => hook(...(args ?? [])), options)

  // Return an object with the store and all of RTL's query functions
  return {
    store,
    rerender: rerender as P extends any[] ? (args: P) => void : () => void,
    ...rest,
  }
}

/** Url / React Query / Tamagui shell; wrapped by {@link TestUniswapProvider} for `useUniswapContext`. */
function SharedUniswapProvider({ children }: Pick<TamaguiProviderProps, 'children'>): JSX.Element {
  return (
    <UrlContext.Provider value={{ useParsedQueryString: () => ({}) as ParsedQs, usePathname: () => '' }}>
      <SharedPersistQueryClientProvider>
        <OGTamaguiProvider config={config} defaultTheme="dark">
          {children}
        </OGTamaguiProvider>
      </SharedPersistQueryClientProvider>
    </UrlContext.Provider>
  )
}
