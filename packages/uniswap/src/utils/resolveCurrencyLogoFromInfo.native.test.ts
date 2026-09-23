import { describe, expect, it } from '@jest/globals'
import { Token } from '@uniswap/sdk-core'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import type { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { buildUniswapAssetsMasterLogoUrl } from 'uniswap/src/utils/buildPreferredTokenLogoSources'
import { buildCurrencyId } from 'uniswap/src/utils/currencyId'
import { resolveCurrencyLogoFromInfo } from 'uniswap/src/utils/resolveCurrencyLogoFromInfo'
import { PUBLIC_WEB_TOKEN_LOGO_DIR } from 'utilities/src/tokens/tokenLogoUrl'

/** Default Jest platform stub (`utilities/src/platform/index.ts`) has `isInterface: false`. */
const USDC_MAINNET = new Token(
  UniverseChainId.Mainnet,
  '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  6,
  'USDC',
  'USD Coin',
)

function makeCurrencyInfo(logoUrl: string | null | undefined): CurrencyInfo {
  return {
    currency: USDC_MAINNET,
    currencyId: buildCurrencyId(USDC_MAINNET.chainId, USDC_MAINNET.address),
    logoUrl: logoUrl ?? null,
  }
}

describe('resolveCurrencyLogoFromInfo (native / non-interface)', () => {
  it('keeps GitHub HTTPS primary when isInterface is false', () => {
    const placeholder = `${PUBLIC_WEB_TOKEN_LOGO_DIR}/logo.png`
    const info = makeCurrencyInfo(placeholder)
    const githubHttps = buildUniswapAssetsMasterLogoUrl(USDC_MAINNET.chainId, USDC_MAINNET.address)
    const resolved = resolveCurrencyLogoFromInfo(info)
    expect(resolved.uri).toBe(githubHttps)
    expect(resolved.uri).toMatch(/^https:\/\/raw\.githubusercontent\.com\//)
  })
})
