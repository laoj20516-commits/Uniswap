import { describe, it, expect, beforeAll, afterEach } from '@jest/globals'
import type { Request } from 'express'
import { buildEmbeddedWalletUpstreamForwardHeaders } from './embeddedWalletConnectProxyService.js'

function mockReq(headers: Record<string, string | string[] | undefined>): Request {
  return { headers } as unknown as Request
}

describe('buildEmbeddedWalletUpstreamForwardHeaders', () => {
  const keys = [
    'EMBEDDED_WALLET_UPSTREAM_FORWARD_ORIGIN',
    'EMBEDDED_WALLET_UPSTREAM_FORWARD_REFERER',
    'EMBEDDED_WALLET_UPSTREAM_REOWN_CLIENT_ID',
    'REACT_APP_REOWN_CLIENT_ID',
  ] as const

  const initial: Record<string, string | undefined> = {}

  beforeAll(() => {
    for (const k of keys) {
      initial[k] = process.env[k]
    }
  })

  afterEach(() => {
    for (const k of keys) {
      if (initial[k] === undefined) {
        delete process.env[k]
      } else {
        process.env[k] = initial[k]
      }
    }
  })

  it('should pass browser Origin and Referer when forwarding override is unset', () => {
    for (const k of keys) {
      delete process.env[k]
    }
    const h = buildEmbeddedWalletUpstreamForwardHeaders(
      mockReq({
        origin: 'http://localhost:3000',
        referer: 'http://localhost:3000/swap',
        'content-type': 'application/json',
      }),
    )
    expect(h.origin).toBe('http://localhost:3000')
    expect(h.referer).toBe('http://localhost:3000/swap')
  })

  it('should override Origin and default Referer when EMBEDDED_WALLET_UPSTREAM_FORWARD_ORIGIN is set', () => {
    for (const k of keys) {
      delete process.env[k]
    }
    process.env['EMBEDDED_WALLET_UPSTREAM_FORWARD_ORIGIN'] = 'https://app.uniswap.org/'
    const h = buildEmbeddedWalletUpstreamForwardHeaders(
      mockReq({
        origin: 'http://localhost:3000',
        'content-type': 'application/json',
      }),
    )
    expect(h.Origin).toBe('https://app.uniswap.org')
    expect(h.Referer).toBe('https://app.uniswap.org/')
  })

  it('should set X-Reown-Client-Id from EMBEDDED_WALLET_UPSTREAM_REOWN_CLIENT_ID over REACT_APP', () => {
    for (const k of keys) {
      delete process.env[k]
    }
    process.env['REACT_APP_REOWN_CLIENT_ID'] = 'from-react'
    process.env['EMBEDDED_WALLET_UPSTREAM_REOWN_CLIENT_ID'] = 'from-backend'
    const h = buildEmbeddedWalletUpstreamForwardHeaders(mockReq({}))
    expect(h['X-Reown-Client-Id']).toBe('from-backend')
  })

  it('should set X-Reown-Client-Id from REACT_APP_REOWN_CLIENT_ID when backend override unset', () => {
    for (const k of keys) {
      delete process.env[k]
    }
    process.env['REACT_APP_REOWN_CLIENT_ID'] = 'react-only'
    const h = buildEmbeddedWalletUpstreamForwardHeaders(mockReq({}))
    expect(h['X-Reown-Client-Id']).toBe('react-only')
  })
})
