import { PropsWithChildren } from 'react'
import { I18nextProvider } from 'react-i18next'
import { GraphqlProvider } from 'src/app/apollo'
import { TraceUserProperties } from 'src/app/components/Trace/TraceUserProperties'
import { ExtensionStatsigProvider } from 'src/app/core/StatsigProvider'
import { DatadogAppNameTag } from 'src/app/datadog'
import { getReduxStore } from 'src/store/store'
import { BlankUrlProvider } from 'uniswap/src/contexts/UrlContext'
import { LocalizationContextProvider } from 'uniswap/src/features/language/LocalizationContext'
import Trace from 'uniswap/src/features/telemetry/Trace'
import i18n from 'uniswap/src/i18n'
import { ErrorBoundary } from 'wallet/src/components/ErrorBoundary/ErrorBoundary'
import { SharedWalletProvider } from 'wallet/src/providers/SharedWalletProvider'

/**
 * Provider order: Redux + Tamagui (via SharedWalletProvider) wrap Statsig so
 * Statsig’s default Tamagui loading UI has ThemeState, matching apps/web
 * (Tamagui outside Statsig). Statsig used to wrap SharedWalletProvider and threw
 * “No parent?” during local bootstrap.
 */
export function BaseAppContainer({
  children,
  appName,
}: PropsWithChildren<{ appName: DatadogAppNameTag }>): JSX.Element {
  return (
    <Trace>
      <I18nextProvider i18n={i18n}>
        <SharedWalletProvider reduxStore={getReduxStore()}>
          <ExtensionStatsigProvider appName={appName}>
            <ErrorBoundary>
              <GraphqlProvider>
                <BlankUrlProvider>
                  <LocalizationContextProvider>
                    <TraceUserProperties />
                    {children}
                  </LocalizationContextProvider>
                </BlankUrlProvider>
              </GraphqlProvider>
            </ErrorBoundary>
          </ExtensionStatsigProvider>
        </SharedWalletProvider>
      </I18nextProvider>
    </Trace>
  )
}
