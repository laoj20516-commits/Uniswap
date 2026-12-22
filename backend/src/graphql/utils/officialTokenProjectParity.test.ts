import { describe, expect, it } from '@jest/globals'

import {
  isTrustWalletAssetsLogoUrl,
  normalizeOfficialTokenDisplayName,
  resolveClientImageUrl,
  shouldReturnUpstreamLogoUrlDirect,
  shouldUseLogoUriFromJson,
  toSameOriginWebMirrorPath,
  unwrapImageProxyUrl,
} from './officialTokenProjectParity.js'

describe('officialTokenProjectParity', () => {
  it('should map USDC on-chain name to USD Coin', () => {
    expect(normalizeOfficialTokenDisplayName('USDC', 'USD//C')).toBe('USD Coin')
  })

  it('should reject trustwallet logos when local logos not preferred', () => {
    process.env.REACT_APP_USE_LOCAL_TOKEN_LOGOS = 'false'
    const tw =
      'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48/logo.png'
    expect(isTrustWalletAssetsLogoUrl(tw)).toBe(true)
    expect(shouldUseLogoUriFromJson(tw)).toBe(false)
    delete process.env.REACT_APP_USE_LOCAL_TOKEN_LOGOS
  })

  it('should normalize loopback absolute /web paths to root-relative', () => {
    expect(toSameOriginWebMirrorPath('http://127.0.0.1:3000/web/token-logos/1_native.png')).toBe(
      '/web/token-logos/1_native.png',
    )
    expect(toSameOriginWebMirrorPath('/web/token-logos/1_native.png')).toBe(
      '/web/token-logos/1_native.png',
    )
  })

  it('should unwrap stale loopback image-proxy to /web path', () => {
    const stale =
      'http://127.0.0.1:3000/api/image-proxy?url=' +
      encodeURIComponent('http://127.0.0.1:3000/web/token-logos/1_native.png')
    expect(resolveClientImageUrl(stale)).toBe('/web/token-logos/1_native.png')
  })

  it('should use root-relative image-proxy for non-CDN http URLs', () => {
    const out = resolveClientImageUrl('http://example.com/logo.png')
    expect(out.startsWith('/api/image-proxy?url=')).toBe(true)
    expect(out.includes('127.0.0.1')).toBe(false)
  })

  it('should unwrap image-proxy to upstream CDN', () => {
    const proxied =
      'http://127.0.0.1:3000/api/image-proxy?url=https%3A%2F%2Fassets.coingecko.com%2Fcoins%2Fimages%2F6319%2Flarge%2FUSD_Coin_icon.png'
    const upstream = unwrapImageProxyUrl(proxied)
    expect(upstream).toContain('assets.coingecko.com')
    expect(shouldReturnUpstreamLogoUrlDirect(proxied)).toBe(true)
  })

  it('should return direct CDN even when REACT_APP_USE_LOCAL_TOKEN_LOGOS=true', () => {
    process.env.REACT_APP_USE_LOCAL_TOKEN_LOGOS = 'true'
    const cdn = 'https://coin-images.coingecko.com/coins/images/6319/large/usdc.png'
    expect(shouldReturnUpstreamLogoUrlDirect(cdn)).toBe(true)
    delete process.env.REACT_APP_USE_LOCAL_TOKEN_LOGOS
  })
})
