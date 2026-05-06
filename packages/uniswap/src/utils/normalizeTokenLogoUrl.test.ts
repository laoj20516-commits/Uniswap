import { normalizeTokenLogoUrl } from 'uniswap/src/utils/normalizeTokenLogoUrl'

const ONE_PX_PNG_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

describe('normalizeTokenLogoUrl', () => {
  it('should return undefined when url is undefined', () => {
    expect(normalizeTokenLogoUrl(undefined)).toBeUndefined()
  })

  it('should return undefined when url is null', () => {
    expect(normalizeTokenLogoUrl(null)).toBeUndefined()
  })

  it('should return undefined when url is empty or whitespace only', () => {
    expect(normalizeTokenLogoUrl('')).toBeUndefined()
    expect(normalizeTokenLogoUrl('   ')).toBeUndefined()
    expect(normalizeTokenLogoUrl('\t\n')).toBeUndefined()
  })

  it('should return undefined for legacy relative placeholder path', () => {
    expect(normalizeTokenLogoUrl('/web/token-logos/logo.png')).toBeUndefined()
  })

  it('should return undefined for same placeholder with leading/trailing spaces', () => {
    expect(normalizeTokenLogoUrl('  /web/token-logos/logo.png  ')).toBeUndefined()
  })

  it('should return undefined when absolute URL pathname is the legacy placeholder', () => {
    expect(normalizeTokenLogoUrl('http://localhost:3000/web/token-logos/logo.png')).toBeUndefined()
    expect(normalizeTokenLogoUrl('https://cdn.example.com/web/token-logos/logo.png')).toBeUndefined()
  })

  it('should preserve non-placeholder http(s) logo URLs', () => {
    expect(normalizeTokenLogoUrl('https://coin-images.coingecko.com/coins/images/6319/large/USDC.png')).toBe(
      'https://coin-images.coingecko.com/coins/images/6319/large/USDC.png',
    )
  })

  it('should preserve other local token-logos paths', () => {
    expect(normalizeTokenLogoUrl('/web/token-logos/1_native.png')).toBe('/web/token-logos/1_native.png')
    expect(normalizeTokenLogoUrl('/web/token-logos/1_0xa0b86991c6218b36c1d19D4a2e9eb0ce3606eb48.png')).toBe(
      '/web/token-logos/1_0xa0b86991c6218b36c1d19D4a2e9eb0ce3606eb48.png',
    )
  })

  it('should preserve data URLs', () => {
    expect(normalizeTokenLogoUrl(ONE_PX_PNG_DATA_URI)).toBe(ONE_PX_PNG_DATA_URI)
  })
})
