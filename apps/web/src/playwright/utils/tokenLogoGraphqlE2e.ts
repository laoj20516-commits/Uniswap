import { expect, type Locator, type Page } from '@playwright/test'
import type { GraphqlInterceptFixture } from 'playwright/utils/tokenDetailsE2e'
import { Mocks } from 'playwright/mocks/mocks'

/** GraphQL `token(chain, address)` address for mainnet native ETH (matches `getNativeTokenDBAddress`). */
export const NATIVE_ETH_GRAPHQL_ADDRESS = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee'

const NATIVE_ETH_GRAPHQL_VARS = {
  chain: 'ETHEREUM',
  address: NATIVE_ETH_GRAPHQL_ADDRESS,
} as const

/**
 * Stubs production GraphQL logo fields (`project.logo.url` / `logoUrl`) with bare symbol `ETH`
 * across TokenWeb, Token, TokenProjects, and TokenPrice (TDP chart).
 */
export async function stubNativeEthBareSymbolLogoGraphql(
  graphql: GraphqlInterceptFixture,
): Promise<void> {
  await graphql.intercept('TokenWeb', Mocks.TokenWeb.eth_native_bare_symbol_logo, {
    ...NATIVE_ETH_GRAPHQL_VARS,
  })
  await graphql.intercept('Token', Mocks.Token.eth_native_bare_symbol_logo, {
    ...NATIVE_ETH_GRAPHQL_VARS,
  })
  await graphql.intercept('TokenProjects', Mocks.TokenProjects.eth_native_bare_symbol_logo, {
    contracts: [{ chain: 'ETHEREUM', address: NATIVE_ETH_GRAPHQL_ADDRESS }],
  })
  await graphql.intercept('TokenPrice', Mocks.TokenPrice.eth_native_empty, {
    ...NATIVE_ETH_GRAPHQL_VARS,
    duration: 'DAY',
    fallback: false,
  })
}

export function attachConsoleErrorCollector(page: Page): string[] {
  const consoleErrors: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text())
    }
  })
  return consoleErrors
}

export function expectNoUniversalImageBareSymbolError(
  consoleErrors: string[],
  bareSymbol = 'ETH',
): void {
  expect(
    consoleErrors.some(
      (line) => line.includes('UniversalImage') && line.includes(bareSymbol),
    ),
  ).toBe(false)
}

/** Asserts GraphQL bare-symbol logos normalize to valid URIs (or letter fallback), never `src="ETH"`. */
export async function assertNormalizedNativeEthLogo(
  container: Locator,
  options?: { timeout?: number; bareSymbol?: string },
): Promise<void> {
  const timeout = options?.timeout ?? 30_000
  const bareSymbol = options?.bareSymbol ?? 'ETH'

  await expect(container.locator(`img[src="${bareSymbol}"]`)).toHaveCount(0, { timeout })

  const images = container.locator('img')
  const imageCount = await images.count()
  for (let i = 0; i < imageCount; i++) {
    const src = await images.nth(i).getAttribute('src')
    if (src) {
      expect(src.trim()).not.toBe(bareSymbol)
      expect(src).toMatch(/^(https?:|\/|data:)/)
    }
  }
}
