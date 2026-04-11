import { describe, it, expect, afterEach } from '@jest/globals'
import { getEmbeddedWalletConnectUpstreamBase } from './embeddedWalletConnectProxyService.js'

describe('embeddedWalletConnectProxyService', () => {
  const saved = process.env['EMBEDDED_WALLET_CONNECT_UPSTREAM_BASE']

  afterEach(() => {
    if (saved === undefined) {
      delete process.env['EMBEDDED_WALLET_CONNECT_UPSTREAM_BASE']
    } else {
      process.env['EMBEDDED_WALLET_CONNECT_UPSTREAM_BASE'] = saved
    }
  })

  it('should trim trailing slash from EMBEDDED_WALLET_CONNECT_UPSTREAM_BASE when set', () => {
    process.env['EMBEDDED_WALLET_CONNECT_UPSTREAM_BASE'] = 'https://embedded-wallet.example.com/'
    expect(getEmbeddedWalletConnectUpstreamBase()).toBe('https://embedded-wallet.example.com')
  })

  it('should default to production gateway /v2 when env unset', () => {
    delete process.env['EMBEDDED_WALLET_CONNECT_UPSTREAM_BASE']
    const base = getEmbeddedWalletConnectUpstreamBase()
    expect(base).toMatch(/\/v2$/)
    expect(base).toMatch(/^https:\/\//)
  })
})
