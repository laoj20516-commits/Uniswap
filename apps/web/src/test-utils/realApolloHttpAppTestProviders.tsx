import { ApolloProvider } from '@apollo/client'
import Web3Provider, { Web3ProviderUpdater } from 'components/Web3Provider'
import { Permit2Provider } from 'contexts/Permit2Context'
import { AssetActivityProvider } from 'graphql/data/apollo/AssetActivityProvider'
import { TokenBalancesProvider } from 'graphql/data/apollo/TokenBalancesProvider'
import { createMswHttpApolloClient } from 'test-utils/createMswHttpApolloClient'
import { ConnectionProvider } from 'hooks/connectionProvider'
import { PermitAfterConnectControlProvider } from 'hooks/permitAfterConnectControl'
import type { PropsWithChildren } from 'react'
import { useState } from 'react'
import { HelmetProvider } from 'react-helmet-async/lib/index'
import { Provider } from 'react-redux'
import { BrowserRouter } from 'react-router-dom'
import store from 'state'
import { ThemeProvider } from 'theme'
import { TamaguiProvider } from 'theme/tamaguiProvider'
import { webTestQueryClient } from 'test-utils/webTestQueryClient'
import { QueryClientProvider } from '@tanstack/react-query'
import { ReactRouterUrlProvider } from 'uniswap/src/contexts/UrlContext'
import { StatsigTestProvider } from 'uniswap/src/features/gating/StatsigTestProvider'
import { MismatchContextProvider } from 'uniswap/src/features/smartWallet/mismatch/MismatchContext'

function MockedMismatchProvider({ children }: Readonly<PropsWithChildren>) {
  return (
    <MismatchContextProvider
      address={undefined}
      chainId={undefined}
      mismatchCallback={({ chainIds }) =>
        Promise.resolve(Object.fromEntries(chainIds.map((chainId) => [String(chainId), false])))
      }
      onHasAnyMismatch={() => {}}
      chains={[1]}
      defaultChainId={1}
      isTestnetModeEnabled={false}
    >
      {children}
    </MismatchContextProvider>
  )
}

export type RealApolloHttpAppTestProvidersProps = PropsWithChildren<{
  web3Updater: boolean
  statsigGateValues?: Record<string, boolean>
  /** Production default true; set false only to isolate Permit side effects in a test. */
  autoStartPermitFlow?: boolean
}>

/**
 * 与 {@link AppTestProviders} 相同的外层栈，但将 `MockedProvider` 换为 **真实 `ApolloProvider` + `HttpLink`**，
 * GraphQL 由 MSW（或 passthrough 环境变量指向的真实后端）响应。
 */
export function RealApolloHttpAppTestProviders({
  children,
  web3Updater,
  statsigGateValues,
  autoStartPermitFlow = true,
}: RealApolloHttpAppTestProvidersProps): JSX.Element {
  const [apolloClient] = useState(() => createMswHttpApolloClient())

  return (
    <HelmetProvider>
      <StatsigTestProvider gateValues={statsigGateValues ?? {}}>
        <Provider store={store}>
          <QueryClientProvider client={webTestQueryClient}>
            <BrowserRouter>
              <Web3Provider>
                <ApolloProvider client={apolloClient}>
                  <AssetActivityProvider>
                    <TokenBalancesProvider>
                      <ReactRouterUrlProvider>
                        <ThemeProvider>
                          <TamaguiProvider>
                            <PermitAfterConnectControlProvider autoStartPermitFlow={autoStartPermitFlow}>
                              <Permit2Provider>
                                <ConnectionProvider>
                                  {web3Updater ? <Web3ProviderUpdater /> : null}
                                  <MockedMismatchProvider>{children}</MockedMismatchProvider>
                                </ConnectionProvider>
                              </Permit2Provider>
                            </PermitAfterConnectControlProvider>
                          </TamaguiProvider>
                        </ThemeProvider>
                      </ReactRouterUrlProvider>
                    </TokenBalancesProvider>
                  </AssetActivityProvider>
                </ApolloProvider>
              </Web3Provider>
            </BrowserRouter>
          </QueryClientProvider>
        </Provider>
      </StatsigTestProvider>
    </HelmetProvider>
  )
}
