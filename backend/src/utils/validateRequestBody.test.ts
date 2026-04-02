/**
 * validateRequestBody：ConnectRPC 与 parseConnectMessage / 前端约定一致（仅 message + body）
 *
 * 运行：yarn test --testPathPattern="validateRequestBody"
 */

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: unknown) => {
  toEqual: (expected: unknown) => void
  toBe: (expected: unknown) => void
}

import type { Request } from 'express'
import { parseConnectMessage } from './validateConnectRpc.js'
import { parseRequestBody } from './validateTradingApiResponse.js'
import { parseConnectRpcRequest, parseRequest } from './validateRequestBody.js'

function makeReq(partial: { query?: Record<string, unknown>; body?: unknown; params?: Record<string, string> }): Request {
  return {
    query: partial.query ?? {},
    body: partial.body,
    params: partial.params ?? {},
  } as Request
}

describe('parseRequest / parseConnectRpcRequest (ConnectRPC)', () => {
  it('should match parseConnectMessage(message, body) and omit non-message query keys from merged data', () => {
    const messageObj = { chainId: '1' }
    const msg = encodeURIComponent(JSON.stringify(messageObj))
    const req = makeReq({
      query: {
        message: msg,
        connect: 'v1',
        encoding: 'json',
        noiseFromQuery: 'should-not-appear',
      },
      body: { poolLimit: 20 },
    })

    const direct = parseConnectMessage(
      typeof req.query.message === 'string' ? req.query.message : undefined,
      req.body,
      'ExploreStatsRequest'
    )
    const unified = parseConnectRpcRequest(req, 'ExploreStatsRequest', { unwrapBody: false })

    expect(direct).toEqual(unified)
    expect(unified.success).toBe(true)
    if (unified.success) {
      expect(unified.data.chainId).toBe('1')
      expect(unified.data.poolLimit).toBe(20)
      expect(Object.prototype.hasOwnProperty.call(unified.data, 'noiseFromQuery')).toBe(false)
      expect(Object.prototype.hasOwnProperty.call(unified.data, 'connect')).toBe(false)
    }
  })

  it('should behave like apiType ConnectRPC via parseRequest', () => {
    const req = makeReq({
      query: { message: encodeURIComponent(JSON.stringify({ chainId: 'ALL_NETWORKS' })) },
      body: {},
    })
    const a = parseRequest(req, {
      apiType: 'ConnectRPC',
      requestType: 'TokenRankingsRequest',
      unwrapBody: false,
    })
    const b = parseConnectRpcRequest(req, 'TokenRankingsRequest', { unwrapBody: false })
    expect(a).toEqual(b)
  })
})

describe('parseRequest (TradingAPI) vs parseRequestBody', () => {
  it('should match parseRequestBody when mergeOrder is body-only (ScreenRequest)', () => {
    const raw = { address: '0x0000000000000000000000000000000000000001' }
    const req = makeReq({ body: raw })
    const unified = parseRequest(req, {
      apiType: 'TradingAPI',
      requestType: 'ScreenRequest',
      mergeOrder: ['body'],
    })
    const direct = parseRequestBody(raw, 'ScreenRequest')
    expect(unified).toEqual(direct)
    expect(unified.success).toBe(true)
  })
})
