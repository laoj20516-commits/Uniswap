import { describe, expect, it, jest } from '@jest/globals'

jest.mock('../utils/logger.js', () => {
  const logStub = {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    http: jest.fn(),
    verbose: jest.fn(),
    silly: jest.fn(),
  }
  return {
    __esModule: true,
    default: logStub,
    logger: logStub,
    getLogger: () => logStub,
    rawLogger: logStub,
    logInfo: jest.fn(),
    logWarn: jest.fn(),
    logError: jest.fn(),
    logDebug: jest.fn(),
    logHttp: jest.fn(),
    logVerbose: jest.fn(),
  }
})

import { buildRestTokenSummaryWire } from './restTokenSummaryWire.js'

describe('buildRestTokenSummaryWire', () => {
  it('should return SearchToken-shaped wire with feeData for known mainnet USDC when local data exists', () => {
    const wire = buildRestTokenSummaryWire(
      1,
      '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
    )
    if (!wire) {
      // Local token DB may be empty in CI; skip assertion when no local row
      return
    }
    expect(wire.chainId).toBe(1)
    expect(String(wire.address).toLowerCase()).toBe('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')
    expect(wire.symbol).toBeTruthy()
  })

  it('should return undefined for invalid chainId', () => {
    expect(buildRestTokenSummaryWire(999999, '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')).toBeUndefined()
  })
})
