import { describe, expect, it } from '@jest/globals'
import { normalizeBlockaidScanPayload } from './blockaidScanNormalize.js'

describe('normalizeBlockaidScanPayload', () => {
  it('should map Blockaid fees + benign result', () => {
    const out = normalizeBlockaidScanPayload({
      result_type: 'Benign',
      fees: { buy: 0, sell: 0, transfer: 0 },
      features: [],
    })
    expect(out?.protectionInfo?.result).toBe('BENIGN')
    expect(out?.feeData?.buyFeeBps).toBe('0')
    expect(out?.protectionInfo?.blockaidFees?.buy).toBe(0)
  })

  it('should map warning token with high fees', () => {
    const out = normalizeBlockaidScanPayload({
      result_type: 'Warning',
      fees: { buy: 0.1, sell: 0.05 },
      features: ['HONEYPOT'],
    })
    expect(out?.protectionInfo?.result).toBe('WARNING')
    expect(out?.feeData?.buyFeeBps).toBe('1000')
    expect(out?.protectionInfo?.attackTypes).toContain('HONEYPOT')
  })

  it('should return null for empty payload', () => {
    expect(normalizeBlockaidScanPayload({})).toBeNull()
  })
})
