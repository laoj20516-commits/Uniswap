import { ensurePngImageUrl } from './ensurePngImageUrl'

describe('ensurePngImageUrl', () => {
  it('should return undefined for undefined input', () => {
    expect(ensurePngImageUrl(undefined)).toBeUndefined()
  })

  it('should return undefined for empty string', () => {
    expect(ensurePngImageUrl('')).toBeUndefined()
  })

  it('should return original URL for non-WebP images', () => {
    const pngUrl = 'https://example.com/token.png'
    const jpgUrl = 'https://example.com/token.jpg'
    expect(ensurePngImageUrl(pngUrl)).toBe(pngUrl)
    expect(ensurePngImageUrl(jpgUrl)).toBe(jpgUrl)
  })

  it('should return proxy URL for WebP images', () => {
    const webpUrlWithExt = 'https://example.com/token.webp'
    const result = ensurePngImageUrl(webpUrlWithExt)
    expect(result).toContain('wsrv.nl')
    expect(result).toContain('output=png')
    expect(result).toContain(encodeURIComponent(webpUrlWithExt))
  })

  it('should return proxy URL when path contains .webp', () => {
    const url = 'https://cdn.example.com/images/abc123.webp?size=256'
    const result = ensurePngImageUrl(url)
    expect(result).toContain('wsrv.nl')
    expect(result).toContain('output=png')
  })
})
