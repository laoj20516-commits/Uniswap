/**
 * Bridging module integration: real chainInfo, logo resolution, and constants — no mocks on
 * `buildPreferredTokenLogoSources` / `resolveCurrencyLogoFromInfo` (same graph as TokenSelector).
 */
import { describe, expect, it, jest } from '@jest/globals'
import { Token } from '@uniswap/sdk-core'
import {
  getBridgingDappUrls,
  getCanonicalBridgingDappUrls,
} from 'uniswap/src/features/bridging/constants'
import { getSwappableTokensErrorText } from 'uniswap/src/features/bridging/utils/swappableTokensError'
import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import type { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { buildPreferredTokenLogoSources } from 'uniswap/src/utils/buildPreferredTokenLogoSources'
import { buildUniswapAssetsMasterLogoUrl } from 'uniswap/src/utils/buildPreferredTokenLogoSources.shared'
import { buildCurrencyId } from 'uniswap/src/utils/currencyId'
import { resolveCurrencyLogoFromInfo } from 'uniswap/src/utils/resolveCurrencyLogoFromInfo'
import { rawGithubHttpsToWebMirrorPath } from 'utilities/src/format/webMirrorPath'
import { DEFAULT_NATIVE_CURRENCY_ADDRESS } from 'utilities/src/tokens/constants'
import { isLocalTokenLogosPreferred } from 'utilities/src/tokens/localTokenLogosEnv'

jest.mock('utilities/src/platform', () => jest.requireActual('utilities/src/platform/index.web.ts'))

jest.mock('utilities/src/tokens/localTokenLogosEnv', () => ({
  isLocalTokenLogosPreferred: jest.fn(() => false),
}))

const mockIsLocalTokenLogosPreferred = isLocalTokenLogosPreferred as jest.MockedFunction<
  typeof isLocalTokenLogosPreferred
>

const t = ((_: string, options?: { defaultValue?: string }) => options?.defaultValue ?? '') as never

describe('bridging constants (integration)', () => {
  it('getCanonicalBridgingDappUrls returns chainInfo.bridge base URLs for supported chains', () => {
    const urls = getCanonicalBridgingDappUrls([
      UniverseChainId.Polygon,
      UniverseChainId.ArbitrumOne,
    ])
    const polygonBridge = getChainInfo(UniverseChainId.Polygon).bridge
    expect(polygonBridge).toBeDefined()
    expect(urls.some((u) => u.includes('polygon'))).toBe(true)
  })

  it('getBridgingDappUrls merges canonical and non-canonical dapp list without duplicates', () => {
    const urls = getBridgingDappUrls([UniverseChainId.Mainnet])
    expect(urls.length).toBeGreaterThan(1)
    expect(new Set(urls).size).toBe(urls.length)
  })
})

describe('bridging swappableTokensError (integration)', () => {
  it('maps 400 validation to chain mismatch copy', () => {
    expect(
      getSwappableTokensErrorText(
        { status: 400, body: { detail: 'Invalid tokenInChainId: 999999' } },
        t,
      ),
    ).toBe('Token and network mismatch. Switch network and try again.')
  })

  it('maps 404 to token unavailable copy', () => {
    expect(
      getSwappableTokensErrorText({ status: 404, body: { detail: 'Token not found on-chain' } }, t),
    ).toBe('This token is unavailable on the selected network.')
  })
})

describe('bridging token logos via resolveCurrencyLogoFromInfo (integration)', () => {
  beforeEach(() => {
    mockIsLocalTokenLogosPreferred.mockReturnValue(false)
  })

  it('prefers GitHub HTTPS over dead /web/token-logos from API (Polygon bridging token)', () => {
    const address = '0xf125d03aa14e6544a2fe147aa997c6722d27300e'
    const token = new Token(UniverseChainId.Polygon, address, 18, 'TKN', 'Bridging Token')
    const localFromApi = `/web/token-logos/137_${address}.png`
    const info: CurrencyInfo = {
      currency: token,
      currencyId: buildCurrencyId(token.chainId, token.address),
      logoUrl: localFromApi,
    }

    const { uri, fallbackSrcs } = resolveCurrencyLogoFromInfo(info)
    const expectedGh = buildUniswapAssetsMasterLogoUrl(UniverseChainId.Polygon, address)
    const expectedMirror = expectedGh ? rawGithubHttpsToWebMirrorPath(expectedGh) : undefined

    expect(uri).toBe(expectedMirror)
    expect(uri).toMatch(/^\/web\/raw\.githubusercontent\.com\/Uniswap\/assets\//)
    expect(fallbackSrcs).toContain(localFromApi)
    expect(uri).not.toBe(localFromApi)
  })

  it('does not use token-icons S3 key for 0xeeee native display address', () => {
    const token = new Token(
      UniverseChainId.Mainnet,
      DEFAULT_NATIVE_CURRENCY_ADDRESS,
      18,
      'ETH',
      'Ether',
    )
    const badApiLogo =
      '/web/token-icons.s3.amazonaws.com/0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee.png'
    const info: CurrencyInfo = {
      currency: token,
      currencyId: buildCurrencyId(token.chainId, token.address),
      logoUrl: badApiLogo,
    }

    const { uri, fallbackSrcs } = resolveCurrencyLogoFromInfo(info)
    const direct = buildPreferredTokenLogoSources(token, badApiLogo)

    expect(direct.uri).not.toContain('0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee')
    expect(uri).toBe(direct.uri)
    expect(fallbackSrcs?.join(',') ?? '').not.toContain('token-icons.s3.amazonaws.com/0xeeee')
  })

  it('matches buildPreferredTokenLogoSources for USDC with CoinGecko remote', () => {
    const usdc = new Token(
      UniverseChainId.Mainnet,
      '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      6,
      'USDC',
      'USD Coin',
    )
    const remote = 'https://coin-images.coingecko.com/coins/images/6319/large/USDC.png'
    const info: CurrencyInfo = {
      currency: usdc,
      currencyId: buildCurrencyId(usdc.chainId, usdc.address),
      logoUrl: remote,
    }

    const resolved = resolveCurrencyLogoFromInfo(info)
    const direct = buildPreferredTokenLogoSources(usdc, remote)

    expect(resolved.uri).toBe(direct.uri)
    expect(resolved.fallbackSrcs).toEqual(
      direct.fallbackSrcs.length ? direct.fallbackSrcs : undefined,
    )
  })
})
