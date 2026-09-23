import { ogImageUrlForImageResponse } from './ogImageUrlForImageResponse'

describe('ogImageUrlForImageResponse', () => {
  it('returns undefined for empty input', () => {
    expect(ogImageUrlForImageResponse(undefined)).toBeUndefined()
    expect(ogImageUrlForImageResponse(null)).toBeUndefined()
    expect(ogImageUrlForImageResponse('')).toBeUndefined()
    expect(ogImageUrlForImageResponse('  ')).toBeUndefined()
  })

  it('returns undefined for .webp path (any case)', () => {
    expect(ogImageUrlForImageResponse('https://cdn.example/a.webp')).toBeUndefined()
    expect(ogImageUrlForImageResponse('https://cdn.example/a.WEBP')).toBeUndefined()
    expect(ogImageUrlForImageResponse('https://cdn.example/a.webp?w=64')).toBeUndefined()
  })

  it('returns undefined when query requests webp from a non-webp path', () => {
    expect(ogImageUrlForImageResponse('https://cdn.example/a.png?format=webp')).toBeUndefined()
    expect(ogImageUrlForImageResponse('https://cdn.example/a.png?fm=webp&w=100')).toBeUndefined()
    expect(ogImageUrlForImageResponse('https://cdn.example/a.png?f=webp')).toBeUndefined()
  })

  it('returns trimmed URL for png / jpeg / svg-style URLs without webp hints', () => {
    expect(ogImageUrlForImageResponse('  https://cdn.example/a.png  ')).toBe('https://cdn.example/a.png')
    expect(ogImageUrlForImageResponse('https://cdn.example/a.jpg')).toBe('https://cdn.example/a.jpg')
    expect(ogImageUrlForImageResponse('https://cdn.example/a.jpeg?w=2')).toBe('https://cdn.example/a.jpeg?w=2')
    expect(ogImageUrlForImageResponse('https://cdn.example/a.png?format=png')).toBe(
      'https://cdn.example/a.png?format=png',
    )
  })

  it('returns URL when path contains webp only as substring (not extension)', () => {
    expect(ogImageUrlForImageResponse('https://cdn.example/webp-assets/logo.png')).toBe(
      'https://cdn.example/webp-assets/logo.png',
    )
  })
})
