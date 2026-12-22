import type { MockedResponse } from '@apollo/client/testing'
import { queries } from '@testing-library/dom'
import { RenderOptions, render, renderHook, type RenderHookOptions } from '@testing-library/react'
import { ReactElement, ReactNode } from 'react'
import {
  AppTestProviders,
  shouldMountWeb3Updater,
} from 'test-utils/appTestProviders'

export type TestRenderOptions = Omit<RenderOptions, 'wrapper'> & {
  /**
   * When true, mounts `Web3ProviderUpdater` (same as production `Updaters`). In Jest this pulls in
   * `useEthersWeb3Provider` → `useConnectorClient`; use only with mocked ethers/wagmi (see `Web3Provider/index.test.tsx`).
   * Default: omitted → off under `isTestEnv()`, on otherwise (e.g. if this util were used outside Jest).
   */
  web3Updater?: boolean
  /** Passed to {@link AppTestProviders} → `StatsigTestProvider` bootstrap (real gates, no hook mocks). */
  statsigGateValues?: Record<string, boolean>
  /** Prepended before default Apollo mocks on {@link AppTestProviders}. */
  apolloMocks?: MockedResponse[]
  /** When set, wraps the tree in `MemoryRouter` with these entries instead of `BrowserRouter`. */
  memoryRouterInitialEntries?: string[]
  /** Wraps the tree in `SwapFormContextProvider`. */
  withSwapFormProvider?: boolean
  /** Passed to {@link AppTestProviders}; default true (production parity). */
  autoStartPermitFlow?: boolean
}

/**
 * 同步 `render`：首次 `act` 不包含 `ConnectionProvider` 子树里 **`useCsrfToken` → `getCsrfToken`**
 * 完成后的 `setState`，`jest-fail-on-console` 会把 React「not wrapped in act」记成失败。
 *
 * 推荐：对挂载完整 `AppTestProviders` 的用例使用 `test-utils/renderAndFlush` 的 `renderAndFlush` /
 * `renderHookAndFlush`（内部会 `await flushProviderAsyncState()`），走 **真实** axios + nock + `useCsrfToken`，勿全局 mock 该 hook。
 *
 * Apollo：`MockLink` 宏任务由 `setupTests.core` 的 `afterEach` 经 {@link flushMockedApolloMacrotasks} 冲刷。
 *
 * Provider 树见 {@link AppTestProviders}（`test-utils/renderInterfaceUI` 等同名导出可一并使用）。
 */
export function renderWithAppProviders(ui: ReactElement, options?: TestRenderOptions) {
  const {
    web3Updater: web3UpdaterOpt,
    statsigGateValues,
    apolloMocks,
    memoryRouterInitialEntries,
    withSwapFormProvider,
    autoStartPermitFlow,
    ...renderOptions
  } = options ?? {}
  const mountUpdater = shouldMountWeb3Updater(web3UpdaterOpt)
  function Wrapper({ children }: { children?: ReactNode }) {
    return (
      <AppTestProviders
        web3Updater={mountUpdater}
        statsigGateValues={statsigGateValues}
        apolloMocks={apolloMocks}
        memoryRouterInitialEntries={memoryRouterInitialEntries}
        withSwapFormProvider={withSwapFormProvider}
        autoStartPermitFlow={autoStartPermitFlow}
      >
        {children}
      </AppTestProviders>
    )
  }
  return render<typeof queries>(ui, { ...renderOptions, wrapper: Wrapper })
}

export type TestRenderHookOptions<Props> = Omit<RenderHookOptions<Props>, 'wrapper'> & {
  web3Updater?: boolean
  statsigGateValues?: Record<string, boolean>
  apolloMocks?: MockedResponse[]
  memoryRouterInitialEntries?: string[]
  withSwapFormProvider?: boolean
  autoStartPermitFlow?: boolean
}

function customRenderHook<Result, Props>(
  hook: (initialProps: Props) => Result,
  options?: TestRenderHookOptions<Props>,
) {
  const {
    web3Updater: web3UpdaterOpt,
    statsigGateValues,
    apolloMocks,
    memoryRouterInitialEntries,
    withSwapFormProvider,
    autoStartPermitFlow,
    ...hookOptions
  } = options ?? {}
  const mountUpdater = shouldMountWeb3Updater(web3UpdaterOpt)
  function Wrapper({ children }: { children?: ReactNode }) {
    return (
      <AppTestProviders
        web3Updater={mountUpdater}
        statsigGateValues={statsigGateValues}
        apolloMocks={apolloMocks}
        memoryRouterInitialEntries={memoryRouterInitialEntries}
        withSwapFormProvider={withSwapFormProvider}
        autoStartPermitFlow={autoStartPermitFlow}
      >
        {children}
      </AppTestProviders>
    )
  }
  return renderHook(hook, { ...hookOptions, wrapper: Wrapper })
}

// Re-export for suites that need an extra flush between assertions (see `renderHookAndFlush`).
export { flushMockedApolloMacrotasks } from 'test-utils/apolloMockFlush'

// eslint-disable-next-line no-restricted-syntax
export * from '@testing-library/react'
export { renderWithAppProviders as render, customRenderHook as renderHook }
