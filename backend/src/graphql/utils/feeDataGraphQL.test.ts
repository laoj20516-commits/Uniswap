import { describe, expect, it } from '@jest/globals'
import { normalizeFeeDataForGraphQL } from './feeDataGraphQL.js'

describe('feeDataGraphQL', () => {
  it('should mark fee data as validated for fast field resolver path', () => {
    const out = normalizeFeeDataForGraphQL({
      buyFeeBps: '100',
      sellFeeBps: '0',
    })
    expect(out?._validated).toBe(true)
    expect(out?.buyFeeBps).toBe('100')
    expect(out?.__typename).toBe('FeeData')
  })

  it('should coerce ingress null to undefined (official Maybe)', () => {
    const out = normalizeFeeDataForGraphQL({
      buyFeeBps: null,
      sellFeeBps: null,
      feeTakenOnTransfer: null,
    })
    expect(out?.buyFeeBps).toBeUndefined()
    expect(out?.sellFeeBps).toBeUndefined()
    expect(out?.feeTakenOnTransfer).toBeUndefined()
  })

  it('should return undefined for null input', () => {
    expect(normalizeFeeDataForGraphQL(null)).toBeUndefined()
  })
})
