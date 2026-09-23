import { afterEach, describe, expect, it } from '@jest/globals'
import type { Request } from 'express'

import {
  buildForGatewayRequestHeaders,
  isForGatewayUpstreamAuthOrUnavailable,
  isForTransactionNotFoundStatus,
  resolveForGatewayUrl,
} from './forGatewayClient.js'

describe('forGatewayClient', () => {
  const envSnapshot: Record<string, string | undefined> = {}

  afterEach(() => {
    for (const [key, value] of Object.entries(envSnapshot)) {
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = value
      }
    }
  })

  it('resolveForGatewayUrl should map path segment to official FOR service URL', () => {
    expect(resolveForGatewayUrl('Transaction')).toBe(
      'https://for.interface.gateway.uniswap.org/v2/FOR.v1.FORService/Transaction'
    )
  })

  it('buildForGatewayRequestHeaders should prefer client X-API-KEY over server key', () => {
    envSnapshot.UNISWAP_API_KEY = process.env.UNISWAP_API_KEY
    process.env.UNISWAP_API_KEY = 'server-key'
    const req = {
      headers: {
        'x-api-key': 'client-key',
        origin: 'http://localhost:3000',
        'x-request-source': 'uniswap-web',
      },
    } as unknown as Request
    const headers = buildForGatewayRequestHeaders(req)
    expect(headers['X-API-KEY']).toBe('client-key')
    expect(headers['Origin']).toBe('http://localhost:3000')
    expect(headers['x-request-source']).toBe('uniswap-web')
  })

  it('isForTransactionNotFoundStatus should treat 404 as pending session', () => {
    expect(isForTransactionNotFoundStatus(404)).toBe(true)
    expect(isForTransactionNotFoundStatus(409)).toBe(false)
  })

  it('isForGatewayUpstreamAuthOrUnavailable should include 409 ACCESS_DENIED', () => {
    expect(isForGatewayUpstreamAuthOrUnavailable(409)).toBe(true)
    expect(isForGatewayUpstreamAuthOrUnavailable(200)).toBe(false)
  })
})
