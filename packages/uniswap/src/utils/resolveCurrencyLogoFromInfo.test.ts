import { describe, expect, it, jest } from '@jest/globals'
import { Token } from '@uniswap/sdk-core'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import type { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import {
  buildPreferredTokenLogoSources,
  buildUniswapAssetsMasterLogoUrl,
} from 'uniswap/src/utils/buildPreferredTokenLogoSources'
import { buildCurrencyId } from 'uniswap/src/utils/currencyId'
import { resolveCurrencyLogoFromInfo } from 'uniswap/src/utils/resolveCurrencyLogoFromInfo'
import { rawGithubHttpsToWebMirrorPath } from 'utilities/src/format/webMirrorPath'
import { PUBLIC_WEB_TOKEN_LOGO_DIR } from 'utilities/src/tokens/tokenLogoUrl'

jest.mock('utilities/src/platform', () => jest.requireActual('utilities/src/platform/index.web.ts'))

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

describe('resolveCurrencyLogoFromInfo', () => {
  it('matches buildPreferredTokenLogoSources for the same CurrencyInfo inputs', () => {
    const remote = 'https://coin-images.coingecko.com/coins/images/6319/large/USDC.png'
    const info = makeCurrencyInfo(remote)
    const direct = buildPreferredTokenLogoSources(USDC_MAINNET, remote)
    const resolved = resolveCurrencyLogoFromInfo(info)
    expect(resolved.uri).toBe(direct.uri)
    expect(resolved.fallbackSrcs).toEqual(
      direct.fallbackSrcs.length ? direct.fallbackSrcs : undefined,
    )
    expect(resolved.chainId).toBe(USDC_MAINNET.chainId)
    expect(resolved.symbol).toBe(USDC_MAINNET.symbol)
  })

  it('resolves generic S3 placeholder logoUrl to Uniswap assets web mirror path on web interface', () => {
    const placeholder = `${PUBLIC_WEB_TOKEN_LOGO_DIR}/logo.png`
    const info = makeCurrencyInfo(placeholder)
    const resolved = resolveCurrencyLogoFromInfo(info)
    const githubHttps = buildUniswapAssetsMasterLogoUrl(USDC_MAINNET.chainId, USDC_MAINNET.address)
    const mirror = githubHttps ? rawGithubHttpsToWebMirrorPath(githubHttps) : undefined
    expect(resolved.uri).toBe(mirror)
    expect(resolved.uri).toMatch(/^\/web\/raw\.githubusercontent\.com\//)
  })
})
