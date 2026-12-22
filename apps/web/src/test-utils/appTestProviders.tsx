import type { MockedResponse } from '@apollo/client/testing'
import { MockedProvider } from '@apollo/client/testing'
import { QueryClientProvider } from '@tanstack/react-query'
import Web3Provider, { Web3ProviderUpdater } from 'components/Web3Provider'
import { Permit2Provider } from 'contexts/Permit2Context'
import { AssetActivityProvider } from 'graphql/data/apollo/AssetActivityProvider'
import { TokenBalancesProvider } from 'graphql/data/apollo/TokenBalancesProvider'
import { ConnectionProvider } from 'hooks/connectionProvider'
import { PermitAfterConnectControlProvider } from 'hooks/permitAfterConnectControl'
import type { PropsWithChildren } from 'react'
import { HelmetProvider } from 'react-helmet-async/lib/index'
import { Provider } from 'react-redux'
import { BrowserRouter, MemoryRouter } from 'react-router-dom'
import store from 'state'
import { ThemeProvider } from 'theme'
import { TamaguiProvider } from 'theme/tamaguiProvider'
import { webTestQueryClient } from 'test-utils/webTestQueryClient'
import { ReactRouterUrlProvider } from 'uniswap/src/contexts/UrlContext'
import { SwapFormContextProvider } from 'uniswap/src/features/transactions/swap/contexts/SwapFormContext'
import {
  ActivityWebDocument,
  OnAssetActivityDocument,
  PortfolioBalancesDocument,
  ProtectionResult,
  SafetyLevel,
  TokenDocument,
  TokenStandard,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { StatsigTestProvider } from 'uniswap/src/features/gating/StatsigTestProvider'
import { MismatchContextProvider } from 'uniswap/src/features/smartWallet/mismatch/MismatchContext'
import { isTestEnv } from 'utilities/src/environment/env'

/** Mainnet USDC logo — align with snapshots that assert token image `src`. */
const USDC_ETHEREUM_LOGO_URL =
  'https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48/logo.png'

function tokenProjectLogoUrlForMock(chain: string | undefined, address: string): string {
  if (chain === 'ETHEREUM' && address.toLowerCase() === '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48') {
    return USDC_ETHEREUM_LOGO_URL
  }
  return 'https://example.com/logo.png'
}

/**
 * Default GraphQL stubs for `TokenBalancesProvider` / `AssetActivityProvider`. Without these, `MockedProvider`
 * treats unmatched operations as errors; Apollo then calls `onError` outside `act`.
 */
export const defaultApolloMocks: MockedResponse[] = [
  {
    request: { query: OnAssetActivityDocument },
    variableMatcher: () => true,
    maxUsageCount: Number.MAX_SAFE_INTEGER,
    result: { data: { onAssetActivity: null } },
  },
  {
    request: { query: PortfolioBalancesDocument },
    variableMatcher: () => true,
    maxUsageCount: Number.MAX_SAFE_INTEGER,
    result: {
      data: {
        portfolios: [
          {
            __typename: 'Portfolio',
            id: 'jest-mock-portfolio',
            tokensTotalDenominatedValue: { __typename: 'Amount', value: 0 },
            tokensTotalDenominatedValueChange: {
              __typename: 'AmountChange',
              absolute: { __typename: 'Amount', value: 0 },
              percentage: { __typename: 'Amount', value: 0 },
            },
            tokenBalances: [],
          },
        ],
      },
    },
  },
  {
    request: { query: ActivityWebDocument },
    variableMatcher: () => true,
    maxUsageCount: Number.MAX_SAFE_INTEGER,
    result: {
      data: {
        portfolios: [
          {
            __typename: 'Portfolio',
            id: 'jest-mock-activity-portfolio',
            assetActivities: [],
          },
        ],
      },
    },
  },
  {
    request: { query: TokenDocument },
    variableMatcher: () => true,
    maxUsageCount: Number.MAX_SAFE_INTEGER,
    result: (variables) => {
      const vars = variables as { chain?: string; address?: string | null }
      if (!vars?.address) {
        return { data: { token: null } }
      }
      const { chain, address } = vars
      return {
        data: {
          token: {
            __typename: 'Token' as const,
            id: `${chain}_${address}`,
            address,
            chain,
            decimals: 6,
            name: 'Mock Token',
            standard: TokenStandard.Erc20,
            symbol: 'MOCK',
            project: {
              __typename: 'TokenProject' as const,
              id: `project_${chain}_${address}`,
              isSpam: false,
              name: 'Mock',
              safetyLevel: SafetyLevel.Verified,
              spamCode: 0,
              logo: {
                __typename: 'Image' as const,
                id: 'jest-logo',
                url: tokenProjectLogoUrlForMock(chain, address),
              },
              tokens: [{ __typename: 'Token' as const, chain, address }],
            },
            feeData: { __typename: 'FeeData' as const, buyFeeBps: '0', sellFeeBps: '0' },
            protectionInfo: {
              __typename: 'ProtectionInfo' as const,
              result: ProtectionResult.Benign,
              attackTypes: [],
              blockaidFees: {
                __typename: 'BlockaidFees' as const,
                buy: 0,
                sell: 0,
                transfer: 0,
              },
            },
          },
        },
      }
    },
  },
]

export function shouldMountWeb3Updater(web3UpdaterOption?: boolean): boolean {
  if (web3UpdaterOption !== undefined) {
    return web3UpdaterOption
  }
  return !isTestEnv()
}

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

export type AppTestProvidersProps = PropsWithChildren<{
  /** When true, mounts `Web3ProviderUpdater` (see `test-utils/render` JSDoc). */
  web3Updater: boolean
  /**
   * Optional Statsig gate bootstrap for RTL (same mechanism as {@link StatsigTestProvider}).
   * Prefer this over nesting a second `StatsigTestProvider` (invalid duplicate client context).
   */
  statsigGateValues?: Record<string, boolean>
  /**
   * Prepended to {@link defaultApolloMocks} so specific operations match first (`MockedProvider` order).
   */
  apolloMocks?: MockedResponse[]
  /** When set, uses `MemoryRouter` instead of `BrowserRouter`. */
  memoryRouterInitialEntries?: string[]
  /** Wraps the tree in `SwapFormContextProvider` (swap delegation / form hooks). */
  withSwapFormProvider?: boolean
  /**
   * Permit2 auto-start after connect. Defaults to true (production parity).
   * Set false only when a test must isolate Permit side effects; prefer boundary mocks.
   */
  autoStartPermitFlow?: boolean
}>

/**
 * Full app-like provider tree for Jest: Statsig, Redux, React Query, `BrowserRouter`, `Web3Provider`, Apollo
 * `MockedProvider` (default mocks), activity/balance providers, `ReactRouterUrlProvider`, theme stack,
 * `Permit2Provider`, `ConnectionProvider`, optional `Web3ProviderUpdater`, mismatch stub.
 *
 * Same ordering as production `index.tsx` where it matters for wagmi + Connection.
 */
export function AppTestProviders({
  children,
  web3Updater,
  statsigGateValues,
  apolloMocks,
  memoryRouterInitialEntries,
  withSwapFormProvider = false,
  autoStartPermitFlow = true,
}: AppTestProvidersProps) {
  const mergedApolloMocks = [...(apolloMocks ?? []), ...defaultApolloMocks]
  const RouterComponent = memoryRouterInitialEntries ? MemoryRouter : BrowserRouter
  const routerProps = memoryRouterInitialEntries ? { initialEntries: memoryRouterInitialEntries } : {}
  const content = withSwapFormProvider ? (
    <SwapFormContextProvider>{children}</SwapFormContextProvider>
  ) : (
    children
  )
  return (
    <HelmetProvider>
      {/*
        Real `uniswap/src/features/gating/hooks` (no global jest.mock): bootstrap Statsig synchronously so
        `useStatsigClient` / `useFeatureGate` are not stuck on noop + warnings. Empty `gateValues` ⇒ flags off.
        Pass `statsigGateValues` from `render(..., { statsigGateValues })` instead of nesting another Statsig root.
      */}
      <StatsigTestProvider gateValues={statsigGateValues ?? {}}>
        <Provider store={store}>
          <QueryClientProvider client={webTestQueryClient}>
            <RouterComponent {...routerProps}>
              <Web3Provider>
                <MockedProvider mocks={mergedApolloMocks} showWarnings={false}>
                  <AssetActivityProvider>
                    <TokenBalancesProvider>
                      <ReactRouterUrlProvider>
                        <ThemeProvider>
                          <TamaguiProvider>
                            <PermitAfterConnectControlProvider autoStartPermitFlow={autoStartPermitFlow}>
                              <Permit2Provider>
                                <ConnectionProvider>
                                  {web3Updater ? <Web3ProviderUpdater /> : null}
                                  <MockedMismatchProvider>{content}</MockedMismatchProvider>
                                </ConnectionProvider>
                              </Permit2Provider>
                            </PermitAfterConnectControlProvider>
                          </TamaguiProvider>
                        </ThemeProvider>
                      </ReactRouterUrlProvider>
                    </TokenBalancesProvider>
                  </AssetActivityProvider>
                </MockedProvider>
              </Web3Provider>
            </RouterComponent>
          </QueryClientProvider>
        </Provider>
      </StatsigTestProvider>
    </HelmetProvider>
  )
}
