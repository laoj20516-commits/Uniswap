import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import type { Request } from 'express'

jest.mock('./quoteOfficialProxy.js', () => ({
  proxyOfficialTradingApiQuote: jest.fn(),
}))
jest.mock('./unifiedRoutingQuoteMode.js', () => ({
  shouldAttemptOfficialQuoteProxy: jest.fn(),
}))

import { proxyOfficialTradingApiQuote } from './quoteOfficialProxy.js'
import { tryOfficialTradingApiQuotePassthrough } from './tryOfficialTradingApiQuotePassthrough.js'
import { shouldAttemptOfficialQuoteProxy } from './unifiedRoutingQuoteMode.js'

const mockShouldAttempt = shouldAttemptOfficialQuoteProxy as jest.MockedFunction<
  typeof shouldAttemptOfficialQuoteProxy
>
const mockProxy = proxyOfficialTradingApiQuote as jest.MockedFunction<typeof proxyOfficialTradingApiQuote>

function fakeReq(): Request {
  return { get: () => undefined } as unknown as Request
}

describe('tryOfficialTradingApiQuotePassthrough', () => {
  beforeEach(() => {
    mockShouldAttempt.mockReset()
    mockProxy.mockReset()
  })

  it('should skip the official hop for USD spot quotes', async () => {
    mockShouldAttempt.mockReturnValue(true)
    const result = await tryOfficialTradingApiQuotePassthrough('quote', fakeReq(), {
      isUSDQuote: true,
      tokenIn: 'ETH',
    })
    expect(result).toEqual({ handled: false })
    expect(mockProxy).not.toHaveBeenCalled()
  })

  it('should call the official proxy for non-USD quotes when enabled', async () => {
    mockShouldAttempt.mockReturnValue(true)
    mockProxy.mockResolvedValue({ status: 200, body: { quote: '1' } })
    const result = await tryOfficialTradingApiQuotePassthrough('quote', fakeReq(), {
      isUSDQuote: false,
    })
    expect(result).toEqual({ handled: true, status: 200, body: { quote: '1' } })
    expect(mockProxy).toHaveBeenCalled()
  })

  it('should fall back locally when the official proxy returns 409', async () => {
    mockShouldAttempt.mockReturnValue(true)
    mockProxy.mockResolvedValue({ status: 409, body: { code: 'ACCESS_DENIED' } })
    const result = await tryOfficialTradingApiQuotePassthrough('quote', fakeReq(), {
      tokenIn: 'ETH',
    })
    expect(result).toEqual({ handled: false })
  })
})
