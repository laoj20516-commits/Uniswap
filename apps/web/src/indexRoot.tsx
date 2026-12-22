import { getDeviceId } from '@amplitude/analytics-browser'
import { getOrCreatePersistedAnonymousUserId } from 'utilities/src/statsig/getOrCreatePersistedAnonymousUserId'
import { PortalProvider } from '@tamagui/portal'
import { QueryClientPersistProvider } from 'components/PersistQueryClient'
import Web3Provider, { WalletCapabilitiesEffects, Web3ProviderUpdater } from 'components/Web3Provider'
import { PlaywrightWagmiE2eSelectChainBridge } from 'components/Web3Provider/PlaywrightWagmiE2eSelectChainBridge'
import { WebUniswapProvider } from 'components/Web3Provider/WebUniswapContext'
import { Permit2Provider } from 'contexts/Permit2Context'
import { ApolloPersistProvider } from 'graphql/data/apollo/ApolloPersistProvider'
import { AssetActivityProvider } from 'graphql/data/apollo/AssetActivityProvider'
import { TokenBalancesProvider } from 'graphql/data/apollo/TokenBalancesProvider'
import { useAccount } from 'hooks/useAccount'
import { ConnectionProvider } from 'hooks/connectionProvider'
import { FiatCurrencyProvider } from 'i18n/FiatCurrencyProvider'
import { LanguageProvider } from 'i18n/LanguageProvider'
import App from 'pages/App'
import type { ReactElement } from 'react'
import { PropsWithChildren, StrictMode, useEffect, useMemo } from 'react'
import { Helmet, HelmetProvider } from 'react-helmet-async/lib/index'
import { I18nextProvider } from 'react-i18next'
import { Provider } from 'react-redux'
import { BrowserRouter, HashRouter, useLocation } from 'react-router-dom'
import store from 'state'
import { ActivityStateUpdater } from 'state/activity/updater'
import ApplicationUpdater from 'state/application/updater'
import FiatOnRampTransactionsUpdater from 'state/fiatOnRampTransactions/updater'
import ListsQueryUpdater from 'state/lists/ListsQueryUpdater'
import { TokenListProvider } from 'state/lists/TokenListProvider'
import LogsUpdater from 'state/logs/updater'
import { ThemeProvider, ThemedGlobalStyle } from 'theme'
import { SystemThemeUpdater, ThemeColorMetaUpdater } from 'theme/components/ThemeToggle'
import { TamaguiProvider } from 'theme/tamaguiProvider'
import { ReactRouterUrlProvider } from 'uniswap/src/contexts/UrlContext'
import { StatsigProviderWrapper } from 'uniswap/src/features/gating/StatsigProviderWrapper'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { getFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { StatsigUser, useStatsigClient } from 'uniswap/src/features/gating/sdk/statsig'
import { syncStatsigUser } from 'uniswap/src/features/gating/sdk/syncStatsigUser'
import { LocalizationContextProvider } from 'uniswap/src/features/language/LocalizationContext'
import i18n from 'uniswap/src/i18n'
import { initializeDatadog } from 'uniswap/src/utils/datadog'
import { isLocalDatadogObservabilityMode } from 'utilities/src/logger/datadog/isLocalDatadog'
import { setDatadogRumUserProperty } from 'uniswap/src/utils/datadogRumUserProperty'
import { isDevEnv } from 'utilities/src/environment/env'
import { isBrowserRouterEnabled } from 'utils/env'
import { getCanonicalUrl } from 'utils/urlRoutes'

function RouterCanonicalLink() {
  const location = useLocation()
  return (
    <Helmet>
      <link rel="canonical" href={getCanonicalUrl(location.pathname)} />
    </Helmet>
  )
}

function Updaters() {
  return (
    <>
      <ListsQueryUpdater />
      <SystemThemeUpdater />
      <ThemeColorMetaUpdater />
      <ApplicationUpdater />
      <ActivityStateUpdater />
      <LogsUpdater />
      <FiatOnRampTransactionsUpdater />
      <Web3ProviderUpdater />
      <PlaywrightWagmiE2eSelectChainBridge />
    </>
  )
}

function GraphqlProviders({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <ApolloPersistProvider>
      <AssetActivityProvider>
        <TokenBalancesProvider>{children}</TokenBalancesProvider>
      </AssetActivityProvider>
    </ApolloPersistProvider>
  )
}

function StatsigWebContextSync() {
  const account = useAccount()
  const amplitudeDeviceId = getDeviceId()
  const { client } = useStatsigClient()

  const statsigUser: StatsigUser = useMemo(
    () => ({
      userID: amplitudeDeviceId || getOrCreatePersistedAnonymousUserId(),
      customIDs: { address: account.address ?? '' },
    }),
    [account.address, amplitudeDeviceId],
  )

  useEffect(() => {
    if (!client) {
      return undefined
    }
    const controller = new AbortController()
    syncStatsigUser({ client, user: statsigUser, signal: controller.signal }).catch(() => undefined)
    return () => controller.abort()
  }, [client, statsigUser])

  useEffect(() => {
    setDatadogRumUserProperty('connection', {
      type: account.connector?.type,
      name: account.connector?.name,
      rdns: account.connector?.id,
      address: account.address,
      status: account.status,
    })
  }, [account])

  return null
}

function StatsigProvider({ children }: Readonly<PropsWithChildren>) {
  const amplitudeDeviceId = getDeviceId()
  const statsigUser: StatsigUser = useMemo(
    () => ({
      userID: amplitudeDeviceId || getOrCreatePersistedAnonymousUserId(),
      customIDs: { address: '' },
    }),
    [amplitudeDeviceId],
  )

  const onStatsigInit = () => {
    const isDatadogEnabled = getFeatureFlag(FeatureFlags.Datadog)
    if (isLocalDatadogObservabilityMode() || (isDatadogEnabled && !isDevEnv())) {
      initializeDatadog('web').catch(() => undefined)
    }
    return undefined
  }

  return (
    <StatsigProviderWrapper user={statsigUser} onInit={onStatsigInit}>
      <StatsigWebContextSync />
      <WalletCapabilitiesEffects />
      {children}
    </StatsigProviderWrapper>
  )
}

const Router = isBrowserRouterEnabled() ? BrowserRouter : HashRouter

/**
 * 与生产 `index.tsx` 中 `createRoot(...).render(...)` 使用的根树一致，供单测挂载，避免导入入口模块触发二次 `createRoot`。
 */
export function InterfaceApplicationRoot(): ReactElement {
  return (
    <Web3Provider>
      <StrictMode>
        <HelmetProvider>
          <ReactRouterUrlProvider>
            <Provider store={store}>
              <QueryClientPersistProvider>
                <TokenListProvider>
                  <Router>
                    <I18nextProvider i18n={i18n}>
                      <LanguageProvider>
                        <FiatCurrencyProvider>
                          <ThemeProvider>
                            <TamaguiProvider>
                              <RouterCanonicalLink />
                              <StatsigProvider>
                                <WebUniswapProvider>
                                  <GraphqlProviders>
                                    <LocalizationContextProvider>
                                      <PortalProvider>
                                        <Permit2Provider>
                                          <ConnectionProvider>
                                            <Updaters />
                                            <ThemedGlobalStyle />
                                            <App />
                                          </ConnectionProvider>
                                        </Permit2Provider>
                                      </PortalProvider>
                                    </LocalizationContextProvider>
                                  </GraphqlProviders>
                                </WebUniswapProvider>
                              </StatsigProvider>
                            </TamaguiProvider>
                          </ThemeProvider>
                        </FiatCurrencyProvider>
                      </LanguageProvider>
                    </I18nextProvider>
                  </Router>
                </TokenListProvider>
              </QueryClientPersistProvider>
            </Provider>
          </ReactRouterUrlProvider>
        </HelmetProvider>
      </StrictMode>
    </Web3Provider>
  )
}
