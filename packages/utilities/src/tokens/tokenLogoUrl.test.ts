import {
  LEGACY_PUBLIC_WEB_TOKEN_LOGOS_DIR,
  PUBLIC_WEB_TOKEN_ICONS_S3_DIR,
  PUBLIC_WEB_TOKEN_LOGO_DIR,
  WEB_TOKEN_ICONS_S3_EVM_ADDRESS_FILE_RE,
  WEB_TOKEN_LOGOS_CHAIN_ADDRESS_FILE_RE,
  isGenericTokenLogoPlaceholder,
  isLikelyTokenLogoUrlString,
  normalizeTokenLogoUrl,
  unwrapImageProxyUrl,
} from 'utilities/src/tokens/tokenLogoUrl'

const ONE_PX_PNG_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

const UNISWAP_ASSETS_USDC =
  'https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0x6B175474E89094C44Da98b954EedeAC495271d0F/logo.png'

describe('tokenLogoUrl', () => {
  it('exposes PUBLIC_WEB_TOKEN_ICONS_S3_DIR as the canonical local mirror root', () => {
    expect(PUBLIC_WEB_TOKEN_ICONS_S3_DIR).toBe('/web/token-icons.s3.amazonaws.com')
    expect(PUBLIC_WEB_TOKEN_LOGO_DIR).toBe(PUBLIC_WEB_TOKEN_ICONS_S3_DIR)
  })

  it('WEB_TOKEN_LOGOS_CHAIN_ADDRESS_FILE_RE matches legacy per-chain paths only', () => {
    expect(
      WEB_TOKEN_LOGOS_CHAIN_ADDRESS_FILE_RE.test(
        `${LEGACY_PUBLIC_WEB_TOKEN_LOGOS_DIR}/1_0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48.png`,
      ),
    ).toBe(true)
    expect(
      WEB_TOKEN_LOGOS_CHAIN_ADDRESS_FILE_RE.test(`${LEGACY_PUBLIC_WEB_TOKEN_LOGOS_DIR}/logo.png`),
    ).toBe(false)
    expect(
      WEB_TOKEN_LOGOS_CHAIN_ADDRESS_FILE_RE.test(`${LEGACY_PUBLIC_WEB_TOKEN_LOGOS_DIR}/eth.png`),
    ).toBe(false)
  })

  it('WEB_TOKEN_ICONS_S3_EVM_ADDRESS_FILE_RE matches S3-style EVM address keys under the mirror root', () => {
    expect(
      WEB_TOKEN_ICONS_S3_EVM_ADDRESS_FILE_RE.test(
        `${PUBLIC_WEB_TOKEN_ICONS_S3_DIR}/0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48.png`,
      ),
    ).toBe(true)
    expect(
      WEB_TOKEN_ICONS_S3_EVM_ADDRESS_FILE_RE.test(`${PUBLIC_WEB_TOKEN_ICONS_S3_DIR}/eth.png`),
    ).toBe(false)
  })

  describe('normalizeTokenLogoUrl', () => {
    it('should return undefined when url is empty or whitespace only', () => {
      expect(normalizeTokenLogoUrl(undefined)).toBeUndefined()
      expect(normalizeTokenLogoUrl(null)).toBeUndefined()
      expect(normalizeTokenLogoUrl('')).toBeUndefined()
      expect(normalizeTokenLogoUrl('   ')).toBeUndefined()
    })

    it('should return undefined for generic placeholder paths', () => {
      expect(normalizeTokenLogoUrl('/web/token-logos/logo.png')).toBeUndefined()
      expect(normalizeTokenLogoUrl('/web/token-icons.s3.amazonaws.com/logo.png')).toBeUndefined()
      expect(
        normalizeTokenLogoUrl('http://localhost:3000/web/token-logos/logo.png'),
      ).toBeUndefined()
      expect(
        normalizeTokenLogoUrl('https://cdn.example.com/web/token-logos/logo.png'),
      ).toBeUndefined()
    })

    it('should preserve non-placeholder http(s) and assets URLs ending with /logo.png', () => {
      expect(
        normalizeTokenLogoUrl('https://coin-images.coingecko.com/coins/images/6319/large/USDC.png'),
      ).toBe('https://coin-images.coingecko.com/coins/images/6319/large/USDC.png')
      expect(normalizeTokenLogoUrl(UNISWAP_ASSETS_USDC)).toBe(UNISWAP_ASSETS_USDC)
    })

    it('should preserve other local token-logos paths and data URLs', () => {
      expect(normalizeTokenLogoUrl('  /web/foo.png  ')).toBe('/web/foo.png')
      expect(normalizeTokenLogoUrl('/web/token-logos/1_native.png')).toBe(
        '/web/token-logos/1_native.png',
      )
      expect(
        normalizeTokenLogoUrl('/web/token-logos/1_0xa0b86991c6218b36c1d19D4a2e9eb0ce3606eb48.png'),
      ).toBe('/web/token-logos/1_0xa0b86991c6218b36c1d19D4a2e9eb0ce3606eb48.png')
      expect(normalizeTokenLogoUrl(ONE_PX_PNG_DATA_URI)).toBe(ONE_PX_PNG_DATA_URI)
    })

    it('should return undefined for bare token symbols mistaken as logo URLs', () => {
      expect(normalizeTokenLogoUrl('ETH')).toBeUndefined()
      expect(normalizeTokenLogoUrl('USDC')).toBeUndefined()
    })

    it('should map loopback https to root-relative /web paths and strip loopback placeholders', () => {
      expect(
        normalizeTokenLogoUrl('https://127.0.0.1:3000/web/token-icons.s3.amazonaws.com/logo.png'),
      ).toBeUndefined()
      expect(
        normalizeTokenLogoUrl('https://localhost:3000/web/token-icons.s3.amazonaws.com/eth.png'),
      ).toBe('/web/token-icons.s3.amazonaws.com/eth.png')
    })
  })

  describe('isLikelyTokenLogoUrlString', () => {
    it('should reject bare symbols and accept URL/path shapes', () => {
      expect(isLikelyTokenLogoUrlString('ETH')).toBe(false)
      expect(isLikelyTokenLogoUrlString('/web/token-icons.s3.amazonaws.com/eth.png')).toBe(true)
      expect(isLikelyTokenLogoUrlString('https://example.com/logo.png')).toBe(true)
      expect(isLikelyTokenLogoUrlString('logo.png')).toBe(true)
    })
  })

  describe('isGenericTokenLogoPlaceholder', () => {
    it('should not treat Uniswap assets logo paths as placeholders', () => {
      expect(isGenericTokenLogoPlaceholder(UNISWAP_ASSETS_USDC)).toBe(false)
    })

    it('should treat backend generic logo.png paths as placeholders', () => {
      expect(isGenericTokenLogoPlaceholder('/web/token-icons.s3.amazonaws.com/logo.png')).toBe(true)
    })
  })

  it('unwrapImageProxyUrl decodes inner url from absolute or root-relative proxy', () => {
    const inner = 'http://127.0.0.1:3000/web/token-logos/1_native.png'
    expect(unwrapImageProxyUrl(`/api/image-proxy?url=${encodeURIComponent(inner)}`)).toBe(inner)
    expect(
      unwrapImageProxyUrl(`http://127.0.0.1:3000/api/image-proxy?url=${encodeURIComponent(inner)}`),
    ).toBe(inner)
  })
})
