/**
 * getAbsoluteLogoUrl：本地开发常见误配为 https://127.0.0.1:3000，而 CRA 仅 HTTP，
 * 会导致浏览器 ERR_SSL_PROTOCOL_ERROR 与代币白圈占位。
 */

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: unknown) => {
  toBe: (expected: unknown) => void
  toBeNull: () => void
}

jest.mock('../config/env.js', () => ({
  config: {
    domain: 'https://127.0.0.1:3000',
  },
}))

import { getAbsoluteLogoUrl, resolveClientLogoUrl } from './logoUrl.js'

describe('getAbsoluteLogoUrl', () => {
  it('should keep /web mirror paths root-relative for same-origin CRA', () => {
    expect(getAbsoluteLogoUrl('/web/token-logos/logo.png')).toBe('/web/token-logos/logo.png')
  })

  it('should normalize loopback absolute /web URLs to root-relative', () => {
    expect(getAbsoluteLogoUrl('https://127.0.0.1:3000/web/token-logos/logo.png')).toBe('/web/token-logos/logo.png')
    expect(getAbsoluteLogoUrl('http://127.0.0.1:3000/web/token-logos/logo.png')).toBe('/web/token-logos/logo.png')
  })

  it('should leave non-loopback https URLs unchanged', () => {
    expect(
      getAbsoluteLogoUrl(
        'https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0x/logo.png',
      ),
    ).toBe(
      'https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0x/logo.png',
    )
  })

  it('should return null for empty input', () => {
    expect(getAbsoluteLogoUrl(null)).toBeNull()
    expect(getAbsoluteLogoUrl('')).toBeNull()
    expect(getAbsoluteLogoUrl('   ')).toBeNull()
  })

  it('should pass through data URLs', () => {
    expect(getAbsoluteLogoUrl('data:image/png;base64,abc')).toBe('data:image/png;base64,abc')
  })

  it('should return null for bare token symbols so resolver can fall back to native logo', () => {
    expect(getAbsoluteLogoUrl('ETH')).toBeNull()
    expect(getAbsoluteLogoUrl('USDC')).toBeNull()
  })

  it('resolveClientLogoUrl matches getAbsoluteLogoUrl and never returns bare symbols', () => {
    expect(resolveClientLogoUrl('ETH')).toBeNull()
    expect(resolveClientLogoUrl('/web/token-logos/1_0x.png')).toBe('/web/token-logos/1_0x.png')
    expect(resolveClientLogoUrl('https://example.com/logo.png')).toBe('https://example.com/logo.png')
  })
})
