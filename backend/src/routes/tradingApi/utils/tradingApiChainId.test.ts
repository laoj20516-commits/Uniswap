import { describe, expect, it } from '@jest/globals'
import { ChainId } from '../../../types/tradingApi.js'
import {
  fromTradingApiChainId,
  isTradingApiChainId,
  requireTradingApiChainId,
  toTradingApiChainId,
} from './tradingApiChainId.js'

describe('tradingApiChainId', () => {
  it('should round-trip known Trading API chain ids', () => {
    expect(fromTradingApiChainId(ChainId._1)).toBe(1)
    expect(fromTradingApiChainId(ChainId._8453)).toBe(8453)
    expect(toTradingApiChainId(42161)).toBe(ChainId._42161)
  })

  it('should recognize configured enum members', () => {
    expect(isTradingApiChainId(1)).toBe(true)
    expect(isTradingApiChainId(59144)).toBe(true)
    expect(isTradingApiChainId(999999)).toBe(false)
  })

  it('should require chainId when quote field is missing', () => {
    expect(() => requireTradingApiChainId(undefined, 'swap')).toThrow('chainId is required')
    expect(requireTradingApiChainId(ChainId._10, 'swap')).toBe(10)
  })

  it('should reject non-enum chain ids', () => {
    expect(() => toTradingApiChainId(999999)).toThrow('Invalid backend chainId')
    expect(() => toTradingApiChainId(0)).toThrow('Invalid backend chainId')
  })
})
