import { queries } from '@testing-library/dom'
import { RenderOptions, render } from '@testing-library/react'
import { RenderHookOptions, WrapperComponent, renderHook } from '@testing-library/react-hooks'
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
}

/**
 * Default `render` is synchronous. Apollo `MockLink` macrotask flushing runs in `setupTests.core` `afterEach`
 * via {@link flushMockedApolloMacrotasks} from `test-utils/apolloMockFlush`.
 *
 * For heavier wagmi / `useAsyncMemo` settling, still use `renderAndFlush` / `renderHookAndFlush`.
 *
 * Provider tree is {@link AppTestProviders} from `test-utils/appTestProviders` (re-exported from
 * `test-utils/renderInterfaceUI` together with `renderWithAppProviders` for one import surface).
 */
export function renderWithAppProviders(ui: ReactElement, options?: TestRenderOptions) {
  const { web3Updater: web3UpdaterOpt, ...renderOptions } = options ?? {}
  const mountUpdater = shouldMountWeb3Updater(web3UpdaterOpt)
  function Wrapper({ children }: { children?: ReactNode }) {
    return <AppTestProviders web3Updater={mountUpdater}>{children}</AppTestProviders>
  }
  return render<typeof queries>(ui, { ...renderOptions, wrapper: Wrapper })
}

export type TestRenderHookOptions<Props> = Omit<RenderHookOptions<Props>, 'wrapper'> & {
  web3Updater?: boolean
}

function customRenderHook<Result, Props>(
  hook: (initialProps: Props) => Result,
  options?: TestRenderHookOptions<Props>,
) {
  const { web3Updater: web3UpdaterOpt, ...hookOptions } = options ?? {}
  const mountUpdater = shouldMountWeb3Updater(web3UpdaterOpt)
  function Wrapper({ children }: { children?: ReactNode }) {
    return <AppTestProviders web3Updater={mountUpdater}>{children}</AppTestProviders>
  }
  return renderHook(hook, { ...hookOptions, wrapper: Wrapper as WrapperComponent<Props> })
}

// Re-export for suites that need an extra flush between assertions (see `renderHookAndFlush`).
export { flushMockedApolloMacrotasks } from 'test-utils/apolloMockFlush'

// eslint-disable-next-line no-restricted-syntax
export * from '@testing-library/react'
export { renderWithAppProviders as render, customRenderHook as renderHook }
