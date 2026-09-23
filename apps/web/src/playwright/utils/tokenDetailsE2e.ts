import type { Page } from '@playwright/test'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import type { PlaywrightGraphqlClient } from 'playwright/fixtures/graphql'
import { Mocks } from 'playwright/mocks/mocks'
import { UNI, USDT, USDT_ARBITRUM_ONE } from 'uniswap/src/constants/tokens'
import { Chain } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

/** Same address as Explore test 5 / `USDT_ARBITRUM_ONE` (lowercase URL segment). */
export const ARBITRUM_USDT_ADDRESS = USDT_ARBITRUM_ONE.address.toLowerCase()

/** Mainnet USDT URL segment (`USDT` from `uniswap/src/constants/tokens`). */
export const MAINNET_USDT_ADDRESS = USDT.address.toLowerCase()

/** Mainnet UNI URL segment for TDP TokenWeb stubs. */
export const MAINNET_UNI_ADDRESS = UNI[UniverseChainId.Mainnet].address.toLowerCase()

/** Mock-only copy; stable InfoSection assertion without depending on backend project metadata. */
export const ARBITRUM_USDT_TOKENWEB_MOCK_DESCRIPTION =
  'Tether USD is a stablecoin pegged to the US dollar.'

/**
 * TDP GraphQL fixture client — same contract as Playwright `graphql` fixture
 * (`intercept` + optional variables + `waitForResponse`).
 */
export type GraphqlInterceptFixture = PlaywrightGraphqlClient

export function arbitrumUsdtTdpPath(): string {
  return `/explore/tokens/arbitrum/${ARBITRUM_USDT_ADDRESS}`
}

export async function gotoArbitrumUsdtTdp(page: Page): Promise<void> {
  await page.goto(withEagerlyConnectDisabled(arbitrumUsdtTdpPath()), {
    waitUntil: 'domcontentloaded',
  })
}

/** Mirrors production `useTokenWebQuery` variables (`chain` + URL `address`). */
export async function stubArbitrumUsdtTokenWeb(graphql: GraphqlInterceptFixture): Promise<void> {
  await graphql.intercept('TokenWeb', Mocks.TokenWeb.usdt_arbitrum, {
    chain: Chain.Arbitrum,
    address: ARBITRUM_USDT_ADDRESS,
  })
}

/** Mainnet UNI TDP — same `useTokenWebQuery` closed loop as {@link stubMainnetUsdtTokenWeb}. */
export async function stubMainnetUniTokenWeb(graphql: GraphqlInterceptFixture): Promise<void> {
  await graphql.intercept('TokenWeb', Mocks.TokenWeb.uni_mainnet, {
    chain: Chain.Ethereum,
    address: MAINNET_UNI_ADDRESS,
  })
}

/** Mainnet USDT TDP — same `useTokenWebQuery` closed loop as {@link stubArbitrumUsdtTokenWeb}. */
export async function stubMainnetUsdtTokenWeb(graphql: GraphqlInterceptFixture): Promise<void> {
  await graphql.intercept('TokenWeb', Mocks.TokenWeb.usdt_mainnet, {
    chain: Chain.Ethereum,
    address: MAINNET_USDT_ADDRESS,
  })
}

/**
 * TDP `useTokenWebQuery` uses Apollo `cache-and-network` with production `Query.token` cache redirect.
 * Waits for the `TokenWeb` network round-trip (budget: `TDP_E2E_PAGE_READY_TIMEOUT_MS` / `GRAPHQL_SUBGRAPH_QUERY_TIMEOUT_MS`).
 */
export async function waitForArbitrumUsdtTokenWebNetwork(
  graphql: GraphqlInterceptFixture,
): Promise<void> {
  await graphql.waitForResponse('TokenWeb')
}
