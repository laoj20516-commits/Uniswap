import { describe, expect, it } from '@jest/globals'

import {
  isDefaultSpaMetaHtml,
  isTokenMetaHtml,
} from './cloudFunctionsParityProbes'

describe('cloudFunctionsParityProbes', () => {
  it('should detect token meta HTML', () => {
    const html =
      '<meta property="og:title" content="Get USDC on Uniswap" data-rh="true">' +
      '<meta property="twitter:card" content="summary_large_image" data-rh="true">'
    expect(isTokenMetaHtml(html, 'USDC')).toBe(true)
    expect(isTokenMetaHtml(html, 'ETH')).toBe(false)
  })

  it('should detect default SPA meta HTML', () => {
    const html =
      '<title>Uniswap Interface</title><meta property="og:title" content="Uniswap Interface" data-rh="true">'
    expect(isDefaultSpaMetaHtml(html)).toBe(true)
    expect(isDefaultSpaMetaHtml('<title>Other</title>')).toBe(false)
  })
})
