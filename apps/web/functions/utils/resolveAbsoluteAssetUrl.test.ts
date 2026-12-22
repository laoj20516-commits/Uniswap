import { resolveAbsoluteAssetUrl } from './resolveAbsoluteAssetUrl'
import { resolveOgImageUrlForImageResponse } from './ogImageUrlForImageResponse'

describe('resolveAbsoluteAssetUrl', () => {
  const origin = 'http://127.0.0.1:3000'

  it('should prefix root-relative /web paths with origin', () => {
    expect(
      resolveAbsoluteAssetUrl(
        origin,
        '/web/token-logos/1_0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48.png',
      ),
    ).toBe(
      'http://127.0.0.1:3000/web/token-logos/1_0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48.png',
    )
  })

  it('should pass through https URLs unchanged', () => {
    const url = 'https://token-icons.s3.amazonaws.com/eth.png'
    expect(resolveAbsoluteAssetUrl(origin, url)).toBe(url)
  })

  it('should return undefined for empty input', () => {
    expect(resolveAbsoluteAssetUrl(origin, undefined)).toBeUndefined()
    expect(resolveAbsoluteAssetUrl(origin, null)).toBeUndefined()
    expect(resolveAbsoluteAssetUrl(origin, '  ')).toBeUndefined()
  })
})

describe('resolveOgImageUrlForImageResponse', () => {
  const origin = 'http://127.0.0.1:3000'

  it('should resolve relative token logo paths for Satori', () => {
    expect(
      resolveOgImageUrlForImageResponse(
        origin,
        '/web/token-logos/1_0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48.png',
      ),
    ).toBe(
      'http://127.0.0.1:3000/web/token-logos/1_0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48.png',
    )
  })

  it('should still reject webp after resolving origin', () => {
    expect(
      resolveOgImageUrlForImageResponse(origin, '/web/token-logos/1_0xabc.webp'),
    ).toBeUndefined()
  })
})
