// Ordering is intentional and must be preserved: sideEffects followed by functionality.
import 'sideEffects'
import 'utils/polyfills' // 确保 polyfills 在其他导入之前加载

import { getDeviceId } from '@amplitude/analytics-browser'
import { datadogRum } from '@datadog/browser-rum'
import { PortalProvider } from '@tamagui/portal'
import { QueryClientPersistProvider } from 'components/PersistQueryClient'
import Web3Provider, { Web3ProviderUpdater } from 'components/Web3Provider'
import { WebUniswapProvider } from 'components/Web3Provider/WebUniswapContext'
import { Permit2Provider } from 'contexts/Permit2Context'
import { ApolloPersistProvider } from 'graphql/data/apollo/ApolloPersistProvider'
import { AssetActivityProvider } from 'graphql/data/apollo/AssetActivityProvider'
import { TokenBalancesProvider } from 'graphql/data/apollo/TokenBalancesProvider'
import { useAccount } from 'hooks/useAccount'
import { ConnectionProvider } from 'hooks/useConnect'
import { LanguageProvider } from 'i18n/LanguageProvider'
import { BlockNumberProvider } from 'lib/hooks/useBlockNumber'
import App from 'pages/App'
import { PropsWithChildren, StrictMode, useEffect, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import { Helmet, HelmetProvider } from 'react-helmet-async/lib/index'
import { I18nextProvider } from 'react-i18next'
import { configureReanimatedLogger } from 'react-native-reanimated'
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
import { initializeScrollWatcher } from 'uniswap/src/components/modals/ScrollLock.web'
import { ReactRouterUrlProvider } from 'uniswap/src/contexts/UrlContext'
import { StatsigProviderWrapper } from 'uniswap/src/features/gating/StatsigProviderWrapper'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { getFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { StatsigUser } from 'uniswap/src/features/gating/sdk/statsig'
import { LocalizationContextProvider } from 'uniswap/src/features/language/LocalizationContext'
import i18n from 'uniswap/src/i18n'
import { initializeDatadog } from 'uniswap/src/utils/datadog'
import { isDevEnv, isTestEnv } from 'utilities/src/environment/env'
import { isBrowserRouterEnabled } from 'utils/env'
import { unregister as unregisterServiceWorker } from 'utils/serviceWorker'
import { getCanonicalUrl } from 'utils/urlRoutes'

if (window.ethereum) {
  window.ethereum.autoRefreshOnNetworkChange = false
}

if (__DEV__ && !isTestEnv()) {
  configureReanimatedLogger({
    strict: false,
  })
}

function Updaters() {
  const location = useLocation()

  return (
    <>
      <Helmet>
        <link rel="canonical" href={getCanonicalUrl(location.pathname)} />
      </Helmet>
      <ListsQueryUpdater />
      <SystemThemeUpdater />
      <ThemeColorMetaUpdater />
      <ApplicationUpdater />
      <ActivityStateUpdater />
      <LogsUpdater />
      <FiatOnRampTransactionsUpdater />
      <Web3ProviderUpdater />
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
function StatsigProvider({ children }: Readonly<PropsWithChildren>) {
  const account = useAccount()
  const statsigUser: StatsigUser = useMemo(
    () => ({
      userID: getDeviceId() || 'mock-user-id', // 保证 userID 始终有值
      customIDs: { address: account.address ?? '' },
    }),
    [account.address],
  )

  useEffect(() => {
    datadogRum.setUserProperty('connection', {
      type: account.connector?.type,
      name: account.connector?.name,
      rdns: account.connector?.id,
      address: account.address,
      status: account.status,
    })
  }, [account])

  const onStatsigInit = () => {
    const isDatadogEnabled = getFeatureFlag(FeatureFlags.Datadog)
    if (isDatadogEnabled && !isDevEnv()) {
      initializeDatadog('web').catch(() => undefined)
    }
    return undefined
  }

  return (
    <StatsigProviderWrapper user={statsigUser} onInit={onStatsigInit}>
      {children}
    </StatsigProviderWrapper>
  )
}

const container = document.getElementById('root')

if (!container) {
  throw new Error('Failed to find the root element. Make sure there is a <div id="root"></div> in your HTML.')
}

const Router = isBrowserRouterEnabled() ? BrowserRouter : HashRouter

initializeScrollWatcher()

createRoot(container).render(
  <StrictMode>
    <HelmetProvider>
      <ReactRouterUrlProvider>
        <Provider store={store}>
          <QueryClientPersistProvider>
            <TokenListProvider>
              <Router>
                <I18nextProvider i18n={i18n}>
                  <LanguageProvider>
                  <Web3Provider>
                    <ThemeProvider>
                      <TamaguiProvider>
                        <StatsigProvider>
                          <WebUniswapProvider>
                            <GraphqlProviders>
                              <LocalizationContextProvider>
                                <BlockNumberProvider>
                                  <PortalProvider>
                                    <Permit2Provider>
                                      <ConnectionProvider>
                                        <Updaters />
                                        <ThemedGlobalStyle />
                                        <App />
                                      </ConnectionProvider>
                                    </Permit2Provider>
                                  </PortalProvider>
                                </BlockNumberProvider>
                              </LocalizationContextProvider>
                            </GraphqlProviders>
                          </WebUniswapProvider>
                        </StatsigProvider>
                      </TamaguiProvider>
                    </ThemeProvider>
                  </Web3Provider>
                  </LanguageProvider>
                </I18nextProvider>
              </Router>
            </TokenListProvider>
          </QueryClientPersistProvider>
        </Provider>
      </ReactRouterUrlProvider>
    </HelmetProvider>
  </StrictMode>,
)

// We once had a ServiceWorker, and users who have not visited since then may still have it registered.
// This ensures it is truly gone.
unregisterServiceWorker()
