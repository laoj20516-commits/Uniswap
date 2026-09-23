import type { Currency } from '@uniswap/sdk-core'
import { Ether, Token } from '@uniswap/sdk-core'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  buildPreferredTokenLogoSources,
  buildPreferredTokenLogoSourcesFromUrl,
  buildUniswapEthereumMainnetAssetsLogoUrl,
  parseUniswapAssetsLogoUrlForPublicWeb,
} from 'uniswap/src/utils/buildPreferredTokenLogoSources'
import {
  buildNativeUniswapAssetsHttps,
  buildTokenIconsS3AddressLogoUrl,
  buildUniswapAssetsMasterLogoUrl,
} from 'uniswap/src/utils/buildPreferredTokenLogoSources.shared'
import { WEB_RAW_GITHUB_MIRROR_PREFIX } from 'utilities/src/format/urls'
import {
  DEFAULT_NATIVE_CURRENCY_ADDRESS,
  ZERO_ADDRESS_NATIVE_SENTINEL,
} from 'utilities/src/tokens/constants'
import { isLocalTokenLogosPreferred } from 'utilities/src/tokens/localTokenLogosEnv'

jest.mock('utilities/src/tokens/localTokenLogosEnv', () => ({
  isLocalTokenLogosPreferred: jest.fn(() => false),
}))

const mockIsLocalTokenLogosPreferred = isLocalTokenLogosPreferred as jest.MockedFunction<
  typeof isLocalTokenLogosPreferred
>

const USDC_MAINNET = new Token(
  UniverseChainId.Mainnet,
  '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  6,
  'USDC',
  'USD Coin',
)

const USDC_BASE = new Token(
  UniverseChainId.Base,
  '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  6,
  'USDC',
  'USD Coin',
)

describe('buildPreferredTokenLogoSources', () => {
  beforeEach(() => {
    mockIsLocalTokenLogosPreferred.mockReturnValue(false)
  })

  it('uses remote https as primary with optional Uniswap assets https fallback (no /web/ paths)', () => {
    const remote = 'https://coin-images.coingecko.com/coins/images/6319/large/USDC.png'
    const { uri, fallbackSrcs } = buildPreferredTokenLogoSources(USDC_MAINNET, remote, {
      preferPublicWeb: true,
    })
    expect(uri).toBe(remote)
    const gh = buildUniswapAssetsMasterLogoUrl(
      UniverseChainId.Mainnet,
      '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
    )
    expect(fallbackSrcs).toEqual([gh])
  })

  it('ignores remoteHttpsVsLocal option (API compat only)', () => {
    const remote = 'https://tokens.example.com/usdc.png'
    const { uri, fallbackSrcs } = buildPreferredTokenLogoSources(USDC_MAINNET, remote, {
      preferPublicWeb: true,
      remoteHttpsVsLocal: 'localTokenLogosFirst',
    })
    expect(uri).toBe(remote)
    expect(fallbackSrcs.length).toBeGreaterThanOrEqual(0)
  })

  it('for Base ERC20 without remote, uses chain GitHub assets https only', () => {
    const { uri, fallbackSrcs } = buildPreferredTokenLogoSources(USDC_BASE, undefined, {
      preferPublicWeb: true,
    })
    expect(uri).toBe(
      buildUniswapAssetsMasterLogoUrl(
        UniverseChainId.Base,
        '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      ),
    )
    expect(fallbackSrcs).not.toContain(
      buildTokenIconsS3AddressLogoUrl('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'),
    )
    expect(fallbackSrcs.length).toBeGreaterThan(0)
  })

  it('for Uniswap assets https on Base, includes ethereum mainnet same-address https fallback', () => {
    const baseUsdc = buildUniswapAssetsMasterLogoUrl(
      UniverseChainId.Base,
      '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
    )!
    const { uri, fallbackSrcs } = buildPreferredTokenLogoSources(USDC_BASE, baseUsdc, {
      preferPublicWeb: true,
    })
    expect(uri).toBe(baseUsdc)
    const ethUrl = buildUniswapEthereumMainnetAssetsLogoUrl(
      '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
    )
    expect(fallbackSrcs).toContain(ethUrl)
    expect(fallbackSrcs).not.toContain(
      buildTokenIconsS3AddressLogoUrl('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'),
    )
    const baseGh = buildUniswapAssetsMasterLogoUrl(
      UniverseChainId.Base,
      '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
    )!
    expect(fallbackSrcs).not.toContain(baseGh)
  })

  it('replaces generic /web/token-icons…/logo.png placeholder with Uniswap assets https when local logos env is off', () => {
    const { uri, fallbackSrcs } = buildPreferredTokenLogoSources(
      USDC_BASE,
      '/web/token-icons.s3.amazonaws.com/logo.png',
      {
        preferPublicWeb: true,
      },
    )
    expect(uri).toBe(
      buildUniswapAssetsMasterLogoUrl(
        UniverseChainId.Base,
        '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      ),
    )
    expect(fallbackSrcs).toContain('/web/token-icons.s3.amazonaws.com/logo.png')
    expect(fallbackSrcs).not.toContain(
      buildTokenIconsS3AddressLogoUrl('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'),
    )
  })

  it('for Mainnet ERC20 without remote, uses ethereum GitHub assets https', () => {
    const { uri, fallbackSrcs } = buildPreferredTokenLogoSources(USDC_MAINNET, undefined, {
      preferPublicWeb: true,
    })
    expect(uri).toBe(
      buildUniswapAssetsMasterLogoUrl(
        UniverseChainId.Mainnet,
        '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      ),
    )
    expect(fallbackSrcs).not.toContain(
      buildTokenIconsS3AddressLogoUrl('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'),
    )
    expect(fallbackSrcs.length).toBe(0)
  })

  it('for native Ether, uses native branding when logoUrl is missing or a bare symbol', () => {
    const eth = Ether.onChain(UniverseChainId.Mainnet)
    const expectedUri = buildNativeUniswapAssetsHttps(UniverseChainId.Mainnet)
    const wethGithub = buildUniswapAssetsMasterLogoUrl(
      UniverseChainId.Mainnet,
      '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
    )
    for (const remote of [undefined, 'ETH'] as const) {
      const { uri, fallbackSrcs } = buildPreferredTokenLogoSources(eth, remote, {
        preferPublicWeb: true,
      })
      expect(uri).not.toBe(wethGithub)
      expect(uri).toBe(expectedUri)
      expect(fallbackSrcs).not.toContain(
        '/web/token-icons.s3.amazonaws.com/0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2.png',
      )
      expect(fallbackSrcs.length).toBeGreaterThanOrEqual(0)
    }
  })

  it('for Token at native zero address (API convention), matches native Ether sources and skips 0x00 token-icons key', () => {
    const nativeAsToken = new Token(
      UniverseChainId.Mainnet,
      ZERO_ADDRESS_NATIVE_SENTINEL,
      18,
      'ETH',
      'Ether',
    )
    const eth = Ether.onChain(UniverseChainId.Mainnet)
    const zeroKey = buildTokenIconsS3AddressLogoUrl(ZERO_ADDRESS_NATIVE_SENTINEL)
    const { uri, fallbackSrcs } = buildPreferredTokenLogoSources(nativeAsToken, undefined, {
      preferPublicWeb: true,
    })
    const { uri: ethUri, fallbackSrcs: ethFallbacks } = buildPreferredTokenLogoSources(
      eth,
      undefined,
      { preferPublicWeb: true },
    )
    expect(uri).toBe(ethUri)
    expect(uri).toBe(buildNativeUniswapAssetsHttps(UniverseChainId.Mainnet))
    expect(fallbackSrcs).toEqual(ethFallbacks)
    expect(fallbackSrcs).not.toContain(zeroKey)
  })

  it('for Token at 0xeeee display address, uses native logos and ignores S3 mirror for 0xeeee', () => {
    mockIsLocalTokenLogosPreferred.mockReturnValue(false)
    const nativeEeee = new Token(
      UniverseChainId.Mainnet,
      DEFAULT_NATIVE_CURRENCY_ADDRESS,
      18,
      'ETH',
      'Ether',
    )
    const badS3 = '/web/token-icons.s3.amazonaws.com/0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee.png'
    const { uri, fallbackSrcs } = buildPreferredTokenLogoSources(nativeEeee, badS3, {
      preferPublicWeb: true,
    })
    expect(uri).toBe(buildNativeUniswapAssetsHttps(UniverseChainId.Mainnet))
    expect(uri).not.toContain('0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee')
    expect(fallbackSrcs.join(',')).not.toContain('token-icons.s3.amazonaws.com/0xeeee')
  })

  it('for native Ether with generic /web/token-icons…/logo.png, does not use placeholder as sole candidate', () => {
    const eth = Ether.onChain(UniverseChainId.Mainnet)
    const { uri, fallbackSrcs } = buildPreferredTokenLogoSources(
      eth,
      '/web/token-icons.s3.amazonaws.com/logo.png',
      {
        preferPublicWeb: true,
      },
    )
    expect(uri).not.toBe('/web/token-icons.s3.amazonaws.com/logo.png')
    expect(uri).toBe(buildNativeUniswapAssetsHttps(UniverseChainId.Mainnet))
    expect(fallbackSrcs).toContain('/web/token-icons.s3.amazonaws.com/logo.png')
    expect(fallbackSrcs).not.toContain(
      '/web/token-icons.s3.amazonaws.com/0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2.png',
    )
  })

  it('for native with http(s) remote, keeps remote primary and optional official native fallback when distinct', () => {
    const eth = Ether.onChain(UniverseChainId.Mainnet)
    const remote = 'https://token-icons.s3.amazonaws.com/eth.png'
    const { uri, fallbackSrcs } = buildPreferredTokenLogoSources(eth, remote, {
      preferPublicWeb: true,
    })
    expect(uri).toBe(remote)
    const officialNative = buildNativeUniswapAssetsHttps(UniverseChainId.Mainnet)
    if (officialNative && officialNative !== remote) {
      expect(fallbackSrcs).toContain(officialNative)
    }
    expect(fallbackSrcs).not.toContain(
      '/web/token-icons.s3.amazonaws.com/0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2.png',
    )
  })

  it('for native ETH with token-icons S3 remote, prefers /web mirror primary when local logos env is on', () => {
    mockIsLocalTokenLogosPreferred.mockReturnValue(true)
    const eth = Ether.onChain(UniverseChainId.Mainnet)
    const remote = 'https://token-icons.s3.amazonaws.com/eth.png'
    const { uri, fallbackSrcs } = buildPreferredTokenLogoSources(eth, remote, {
      preferPublicWeb: true,
    })
    expect(uri).toBe('/web/token-icons.s3.amazonaws.com/eth.png')
    expect(fallbackSrcs).toContain(remote)
  })

  it('uses direct raw.githubusercontent.com for /web/raw mirror path when local logos env is off', () => {
    const mirror = `${WEB_RAW_GITHUB_MIRROR_PREFIX}Uniswap/assets/master/blockchains/ethereum/assets/0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48/logo.png`
    const { uri, fallbackSrcs } = buildPreferredTokenLogoSources(USDC_MAINNET, mirror, {
      preferPublicWeb: true,
    })
    expect(uri).toBe(
      'https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48/logo.png',
    )
    expect(fallbackSrcs).not.toContain(
      buildTokenIconsS3AddressLogoUrl('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'),
    )
  })

  describe('when REACT_APP_USE_LOCAL_TOKEN_LOGOS=true', () => {
    beforeEach(() => {
      mockIsLocalTokenLogosPreferred.mockReturnValue(true)
    })

    it('prefers Uniswap assets HTTPS over sparse /web/token-logos when local mirror file may be missing', () => {
      const local = '/web/token-logos/1_0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48.png'
      const gh = buildUniswapAssetsMasterLogoUrl(
        UniverseChainId.Mainnet,
        '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      )!
      const { uri, fallbackSrcs } = buildPreferredTokenLogoSources(USDC_MAINNET, local, {
        preferPublicWeb: true,
      })
      expect(uri).toBe(gh)
      expect(fallbackSrcs).toContain(local)
      expect(fallbackSrcs).not.toContain(
        buildTokenIconsS3AddressLogoUrl('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'),
      )
      // Sparse mirror: do not invent sibling `/web/token-icons…` paths that are not on disk.
      expect(fallbackSrcs).not.toContain(
        '/web/token-icons.s3.amazonaws.com/0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48.png',
      )
    })

    it('keeps API HTTPS logo as primary without inventing ghost /web/token-logos fallbacks', () => {
      const remote =
        'https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48/logo.png'
      const { uri, fallbackSrcs } = buildPreferredTokenLogoSources(USDC_MAINNET, remote, {
        preferPublicWeb: true,
      })
      expect(uri).toBe(remote)
      expect(fallbackSrcs).not.toContain(
        '/web/token-logos/1_0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48.png',
      )
      expect(fallbackSrcs).not.toContain(
        buildTokenIconsS3AddressLogoUrl('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'),
      )
    })
  })

  it('prefers Uniswap assets HTTPS over legacy /web/token-logos when local logos env is off', () => {
    mockIsLocalTokenLogosPreferred.mockReturnValue(false)
    const local = '/web/token-logos/1_0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48.png'
    const gh = buildUniswapAssetsMasterLogoUrl(
      UniverseChainId.Mainnet,
      '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
    )!
    const { uri, fallbackSrcs } = buildPreferredTokenLogoSources(USDC_MAINNET, local, {
      preferPublicWeb: true,
    })
    expect(uri).toBe(gh)
    expect(fallbackSrcs).toContain(local)
    expect(fallbackSrcs).not.toContain(
      buildTokenIconsS3AddressLogoUrl('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'),
    )
  })

  describe('when REACT_APP_USE_LOCAL_TOKEN_LOGOS=true (arbitrum WBTC)', () => {
    beforeEach(() => {
      mockIsLocalTokenLogosPreferred.mockReturnValue(true)
    })

    it('prefers arbitrum Uniswap assets HTTPS over sparse /web/token-logos for WBTC', () => {
      const wbtc = new Token(
        UniverseChainId.ArbitrumOne,
        '0x2f2a2543B76A4166549F7aaB2e75Bef0aefC5B0f',
        8,
        'WBTC',
        'Wrapped BTC',
      )
      const local = '/web/token-logos/42161_0x2f2a2543b76a4166549f7aab2e75bef0aefc5b0f.png'
      const gh = buildUniswapAssetsMasterLogoUrl(
        UniverseChainId.ArbitrumOne,
        '0x2f2a2543b76a4166549f7aab2e75bef0aefc5b0f',
      )!
      const { uri, fallbackSrcs } = buildPreferredTokenLogoSources(wbtc, local, {
        preferPublicWeb: true,
      })
      expect(uri).toBe(gh)
      expect(fallbackSrcs).toContain(local)
      expect(fallbackSrcs).not.toContain(
        '/web/token-icons.s3.amazonaws.com/0x2f2a2543b76a4166549f7aab2e75bef0aefc5b0f.png',
      )
    })
  })

  it('for Solana native without logoUrl, prefers chain nativeCurrency logo URL (same as buildNativeUniswapAssetsHttps)', () => {
    const solNative = { isToken: false as const, chainId: UniverseChainId.Solana } as Currency
    const { uri, fallbackSrcs } = buildPreferredTokenLogoSources(solNative, undefined, {
      preferPublicWeb: true,
    })
    expect(uri).toBe(buildNativeUniswapAssetsHttps(UniverseChainId.Solana))
    expect(fallbackSrcs).not.toContain(
      '/web/token-icons.s3.amazonaws.com/So11111111111111111111111111111111111111112.png',
    )
  })

  it('prefers Uniswap assets HTTPS over dead token-icons S3 https when local logos env is off', () => {
    const s3 = 'https://token-icons.s3.amazonaws.com/0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48.png'
    const gh = buildUniswapAssetsMasterLogoUrl(
      UniverseChainId.Mainnet,
      '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
    )!
    const { uri, fallbackSrcs } = buildPreferredTokenLogoSources(USDC_MAINNET, s3, {
      preferPublicWeb: true,
    })
    expect(uri).toBe(gh)
    expect(fallbackSrcs).toEqual([s3, gh])
  })
})

describe('parseUniswapAssetsLogoUrlForPublicWeb', () => {
  it('parses ethereum Uniswap assets logo path', () => {
    const url =
      'https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0x6B175474E89094C44Da98b954EedeAC495271d0F/logo.png'
    expect(parseUniswapAssetsLogoUrlForPublicWeb(url)).toEqual({
      chainId: UniverseChainId.Mainnet,
      addressLower: '0x6b175474e89094c44da98b954eedeac495271d0f',
    })
  })

  it('returns null for non-Uniswap-assets URLs', () => {
    expect(
      parseUniswapAssetsLogoUrlForPublicWeb('https://coin-images.coingecko.com/x.png'),
    ).toBeNull()
  })

  it('returns null for TrustWallet-shaped path (same /blockchains/ layout, different org)', () => {
    expect(
      parseUniswapAssetsLogoUrlForPublicWeb(
        'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599/logo.png',
      ),
    ).toBeNull()
  })
})

describe('buildPreferredTokenLogoSourcesFromUrl', () => {
  const githubDai =
    'https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0x6B175474E89094C44Da98b954EedeAC495271d0F/logo.png'

  beforeEach(() => {
    mockIsLocalTokenLogosPreferred.mockReturnValue(false)
  })

  it('passes through https URL unchanged', () => {
    const { uri, fallbackSrcs } = buildPreferredTokenLogoSourcesFromUrl(githubDai, {
      preferPublicWeb: false,
    })
    expect(uri).toBe(githubDai)
    expect(fallbackSrcs).toEqual([])
  })

  it('passes through /web/raw mirror path unchanged', () => {
    const mirror = `${WEB_RAW_GITHUB_MIRROR_PREFIX}Uniswap/assets/master/blockchains/ethereum/assets/0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48/logo.png`
    const { uri, fallbackSrcs } = buildPreferredTokenLogoSourcesFromUrl(mirror, {
      preferPublicWeb: true,
    })
    expect(uri).toBe(mirror)
    expect(fallbackSrcs).toEqual([])
  })

  describe('when REACT_APP_USE_LOCAL_TOKEN_LOGOS=true', () => {
    beforeEach(() => {
      mockIsLocalTokenLogosPreferred.mockReturnValue(true)
    })

    it('for S3 mirror /web/token-icons… address path, FromUrl adds per-chain assets when chainId passed', () => {
      const local =
        '/web/token-icons.s3.amazonaws.com/0x6b175474e89094c44da98b954eedeac495271d0f.png'
      const { uri, fallbackSrcs } = buildPreferredTokenLogoSourcesFromUrl(local, {
        preferPublicWeb: true,
        chainId: UniverseChainId.Mainnet,
      })
      expect(uri).toBe(local)
      expect(fallbackSrcs).toEqual([
        buildUniswapAssetsMasterLogoUrl(
          UniverseChainId.Mainnet,
          '0x6b175474e89094c44da98b954eedeac495271d0f',
        )!,
      ])
    })

    it('for S3 mirror address path without chainId, adds ethereum mainnet assets HTTPS fallback', () => {
      const local =
        '/web/token-icons.s3.amazonaws.com/0x6b175474e89094c44da98b954eedeac495271d0f.png'
      const { uri, fallbackSrcs } = buildPreferredTokenLogoSourcesFromUrl(local, {
        preferPublicWeb: true,
      })
      expect(uri).toBe(local)
      expect(fallbackSrcs).toEqual([
        buildUniswapEthereumMainnetAssetsLogoUrl('0x6b175474e89094c44da98b954eedeac495271d0f'),
      ])
    })

    it('passes through /web/token-logos path and adds GitHub assets HTTPS fallback', () => {
      const local = '/web/token-logos/1_0x6b175474e89094c44da98b954eedeac495271d0f.png'
      const { uri, fallbackSrcs } = buildPreferredTokenLogoSourcesFromUrl(local, {
        preferPublicWeb: true,
      })
      expect(uri).toBe(local)
      expect(fallbackSrcs).toEqual([
        buildUniswapAssetsMasterLogoUrl(
          UniverseChainId.Mainnet,
          '0x6b175474e89094c44da98b954eedeac495271d0f',
        )!,
      ])
    })
  })

  it('prefers GitHub HTTPS for /web/token-logos when local logos env is off', () => {
    mockIsLocalTokenLogosPreferred.mockReturnValue(false)
    const local = '/web/token-logos/1_0x6b175474e89094c44da98b954eedeac495271d0f.png'
    const gh = buildUniswapAssetsMasterLogoUrl(
      UniverseChainId.Mainnet,
      '0x6b175474e89094c44da98b954eedeac495271d0f',
    )!
    const { uri, fallbackSrcs } = buildPreferredTokenLogoSourcesFromUrl(local, {
      preferPublicWeb: true,
    })
    expect(uri).toBe(gh)
    expect(fallbackSrcs).toContain(local)
  })

  it('returns empty when url is missing', () => {
    expect(buildPreferredTokenLogoSourcesFromUrl(undefined, { preferPublicWeb: true })).toEqual({
      uri: undefined,
      fallbackSrcs: [],
    })
  })
})
