/**
 * Interface test render helpers (single import surface).
 *
 * | Export | Providers |
 * |--------|-----------|
 * | {@link renderInterfaceUI} | `I18nextProvider` + `ThemeProvider` + `TamaguiProvider` only |
 * | {@link renderWithAppProviders} | Full app-like tree: `HelmetProvider`, `StatsigTestProvider`, Redux, React Query, `BrowserRouter`, `Web3Provider`, Apollo `MockedProvider` (default mocks), `AssetActivityProvider`, `TokenBalancesProvider`, `ReactRouterUrlProvider`, theme stack, `Permit2Provider`, `ConnectionProvider`, mismatch stub; optional `Web3ProviderUpdater` via `web3Updater` option — same as `import { render } from 'test-utils/render'` |
 *
 * `setupTests` must still run (`setupi18n()`, etc.). Apollo flushing: `flushMockedApolloMacrotasks` in `afterEach` applies to {@link renderWithAppProviders} runs.
 */
import { queries, render, type RenderOptions } from '@testing-library/react'
import i18n from 'i18next'
import type { ReactElement, ReactNode } from 'react'
import { I18nextProvider } from 'react-i18next'
import { ThemeProvider } from 'theme'
import { TamaguiProvider } from 'theme/tamaguiProvider'
import { renderWithAppProviders } from 'test-utils/render'

export type { TestRenderHookOptions, TestRenderOptions } from 'test-utils/render'
export { AppTestProviders, defaultApolloMocks, shouldMountWeb3Updater } from 'test-utils/appTestProviders'

export type InterfaceUIRenderOptions = Omit<RenderOptions, 'wrapper'>

function InterfaceUIProviders({ children }: { children?: ReactNode }) {
  return (
    <I18nextProvider i18n={i18n}>
      <ThemeProvider>
        <TamaguiProvider>{children}</TamaguiProvider>
      </ThemeProvider>
    </I18nextProvider>
  )
}

export function renderInterfaceUI(ui: ReactElement, options?: InterfaceUIRenderOptions) {
  return render<typeof queries>(ui, {
    ...options,
    wrapper: InterfaceUIProviders,
  })
}

export { renderWithAppProviders }

export { act, fireEvent, screen, waitFor, waitForElementToBeRemoved, within } from '@testing-library/react'
