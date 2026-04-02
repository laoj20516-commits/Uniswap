import { MockedProvider } from '@apollo/client/testing'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { queries } from '@testing-library/dom'
import { RenderOptions, render } from '@testing-library/react'
import { RenderHookOptions, WrapperComponent, renderHook } from '@testing-library/react-hooks'
import Web3Provider, { Web3ProviderUpdater } from 'components/Web3Provider'
import { Permit2Provider } from 'contexts/Permit2Context'
import { AssetActivityProvider } from 'graphql/data/apollo/AssetActivityProvider'
import { TokenBalancesProvider } from 'graphql/data/apollo/TokenBalancesProvider'
import { ConnectionProvider } from 'hooks/connectionProvider'
import { PropsWithChildren, ReactElement, ReactNode } from 'react'
import { HelmetProvider } from 'react-helmet-async/lib/index'
import { Provider } from 'react-redux'
import { BrowserRouter } from 'react-router-dom'
import store from 'state'
import { ThemeProvider } from 'theme'
import { TamaguiProvider } from 'theme/tamaguiProvider'
import { ReactRouterUrlProvider } from 'uniswap/src/contexts/UrlContext'
import { MismatchContextProvider } from 'uniswap/src/features/smartWallet/mismatch/MismatchContext'
import { isTestEnv } from 'utilities/src/environment/env'

const queryClient = new QueryClient()

function shouldMountWeb3Updater(web3UpdaterOption?: boolean): boolean {
  if (web3UpdaterOption !== undefined) {
    return web3UpdaterOption
  }
  return !isTestEnv()
}

/** Shared tree for component and hook tests; mirrors `index.tsx` ordering where it matters for wagmi + Connection. */
function WithProvidersInner({
  children,
  web3Updater,
}: Readonly<PropsWithChildren<{ web3Updater: boolean }>>) {
  return (
    <HelmetProvider>
      <Provider store={store}>
        <QueryClientProvider client={queryClient}>
          <BrowserRouter>
            <Web3Provider>
              <MockedProvider showWarnings={false}>
                <AssetActivityProvider>
                  <TokenBalancesProvider>
                    <ReactRouterUrlProvider>
                      <ThemeProvider>
                        <TamaguiProvider>
                          <Permit2Provider>
                            <ConnectionProvider>
                              {web3Updater ? <Web3ProviderUpdater /> : null}
                              <MockedMismatchProvider>{children}</MockedMismatchProvider>
                            </ConnectionProvider>
                          </Permit2Provider>
                        </TamaguiProvider>
                      </ThemeProvider>
                    </ReactRouterUrlProvider>
                  </TokenBalancesProvider>
                </AssetActivityProvider>
              </MockedProvider>
            </Web3Provider>
          </BrowserRouter>
        </QueryClientProvider>
      </Provider>
    </HelmetProvider>
  )
}

function MockedMismatchProvider({ children }: Readonly<PropsWithChildren>) {
  return (
    <MismatchContextProvider
      address={undefined}
      chainId={undefined}
      mismatchCallback={() => Promise.resolve(false)}
      onHasAnyMismatch={() => {}}
      chains={[1]}
      defaultChainId={1}
      isTestnetModeEnabled={false}
    >
      {children}
    </MismatchContextProvider>
  )
}

export type TestRenderOptions = Omit<RenderOptions, 'wrapper'> & {
  /**
   * When true, mounts `Web3ProviderUpdater` (same as production `Updaters`). In Jest this pulls in
   * `useEthersWeb3Provider` → `useConnectorClient`; use only with mocked ethers/wagmi (see `Web3Provider/index.test.tsx`).
   * Default: omitted → off under `isTestEnv()`, on otherwise (e.g. if this util were used outside Jest).
   */
  web3Updater?: boolean
}

const customRender = (ui: ReactElement, options?: TestRenderOptions) => {
  const { web3Updater: web3UpdaterOpt, ...renderOptions } = options ?? {}
  const mountUpdater = shouldMountWeb3Updater(web3UpdaterOpt)
  function Wrapper({ children }: { children?: ReactNode }) {
    return <WithProvidersInner web3Updater={mountUpdater}>{children}</WithProvidersInner>
  }
  return render<typeof queries>(ui, { ...renderOptions, wrapper: Wrapper })
}

export type TestRenderHookOptions<Props> = Omit<RenderHookOptions<Props>, 'wrapper'> & {
  web3Updater?: boolean
}

const customRenderHook = <Result, Props>(
  hook: (initialProps: Props) => Result,
  options?: TestRenderHookOptions<Props>,
) => {
  const { web3Updater: web3UpdaterOpt, ...hookOptions } = options ?? {}
  const mountUpdater = shouldMountWeb3Updater(web3UpdaterOpt)
  function Wrapper({ children }: { children?: ReactNode }) {
    return <WithProvidersInner web3Updater={mountUpdater}>{children}</WithProvidersInner>
  }
  return renderHook(hook, { ...hookOptions, wrapper: Wrapper as WrapperComponent<Props> })
}

// Testing utils may export *.
// eslint-disable-next-line no-restricted-syntax
export * from '@testing-library/react'
export { customRender as render, customRenderHook as renderHook }
