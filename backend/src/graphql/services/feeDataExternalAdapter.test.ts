import { describe, expect, it } from '@jest/globals'
import {
  canonicalTokenAddressForFeeRequest,
  normalizeExternalFeePayload,
  resolveFeeDataExternalMode,
} from './feeDataExternalAdapter.js'
import { Chain } from '../../types/chain.js'

describe('normalizeExternalFeePayload', () => {
  it('should map root-level bps fields', () => {
    const out = normalizeExternalFeePayload({
      sellFeeBps: '100',
      buyFeeBps: '50',
      feeTakenOnTransfer: false,
    })
    expect(out?.sellFeeBps).toBe('100')
    expect(out?.buyFeeBps).toBe('50')
  })

  it('should unwrap data.feeData', () => {
    const out = normalizeExternalFeePayload({
      data: { feeData: { sellFeeBps: '10', buyFeeBps: '20' } },
    })
    expect(out?.sellFeeBps).toBe('10')
    expect(out?.buyFeeBps).toBe('20')
  })

  it('should map blockaidFees fractional buy/sell to bps', () => {
    const out = normalizeExternalFeePayload({
      blockaidFees: { buy: 0.01, sell: 0.005 },
    })
    expect(out?.buyFeeBps).toBe('100')
    expect(out?.sellFeeBps).toBe('50')
  })

  it('should unwrap data.blockaidFees', () => {
    const out = normalizeExternalFeePayload({
      data: { blockaidFees: { buy: 0.02, sell: 0 } },
    })
    expect(out?.buyFeeBps).toBe('200')
  })

  it('should map root fees (Blockaid v0/token/scan) fractional buy/sell/transfer', () => {
    const out = normalizeExternalFeePayload({
      fees: { buy: 0.01, sell: 0.02, transfer: 0 },
    })
    expect(out?.buyFeeBps).toBe('100')
    expect(out?.sellFeeBps).toBe('200')
    expect(out?.feeTakenOnTransfer).toBe(false)
  })

  it('should return null for empty payload', () => {
    expect(normalizeExternalFeePayload({})).toBeNull()
    expect(normalizeExternalFeePayload(null)).toBeNull()
  })
})

describe('canonicalTokenAddressForFeeRequest', () => {
  it('should preserve Solana address case', () => {
    expect(
      canonicalTokenAddressForFeeRequest(Chain.Solana, 'So11111111111111111111111111111111111111112'),
    ).toBe('So11111111111111111111111111111111111111112')
  })

  it('should lowercase EVM address', () => {
    expect(
      canonicalTokenAddressForFeeRequest(Chain.Ethereum, '0xABCDEFabcdef0123456789abcdef0123456789aA'),
    ).toBe('0xabcdefabcdef0123456789abcdef0123456789aa')
  })
})

describe('resolveFeeDataExternalMode', () => {
  it('should default to proxy_json when adapter URL is set', () => {
    expect(resolveFeeDataExternalMode(undefined, 'http://localhost:4010/fee')).toBe('proxy_json')
  })

  it('should default to generic_get when no adapter URL', () => {
    expect(resolveFeeDataExternalMode(undefined, '')).toBe('generic_get')
  })

  it('should honor explicit generic_get with adapter URL', () => {
    expect(resolveFeeDataExternalMode('generic_get', 'http://localhost:4010/fee')).toBe('generic_get')
  })
})
