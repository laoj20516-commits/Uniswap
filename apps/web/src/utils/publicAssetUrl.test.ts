import { describe, expect, it } from '@jest/globals'

import { getPublicAssetUrl } from 'utils/publicAssetUrl'

describe('getPublicAssetUrl', () => {
  const env = process.env as Record<string, string | undefined>
  const prev = env.PUBLIC_URL

  afterEach(() => {
    env.PUBLIC_URL = prev
  })

  it('should prefix with leading slash when PUBLIC_URL is empty', () => {
    env.PUBLIC_URL = ''
    expect(getPublicAssetUrl('wallet/wallet-one-link-qr-light.svg')).toBe(
      '/wallet/wallet-one-link-qr-light.svg',
    )
  })

  it('should join subpath PUBLIC_URL without double slashes', () => {
    env.PUBLIC_URL = '/my-app'
    expect(getPublicAssetUrl('wallet/wallet-one-link-qr-light.svg')).toBe(
      '/my-app/wallet/wallet-one-link-qr-light.svg',
    )
  })

  it('should accept path with leading slash', () => {
    env.PUBLIC_URL = '/app/'
    expect(getPublicAssetUrl('/x.svg')).toBe('/app/x.svg')
  })
})
