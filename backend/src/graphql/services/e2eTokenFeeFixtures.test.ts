import { afterEach, describe, expect, it } from '@jest/globals'
import { getE2eTokenFeeFixture } from './e2eTokenFeeFixtures.js'

const NEURAL = '0x32b053f2cba79f80ada5078cb6b305da92bde6e1'

describe('getE2eTokenFeeFixture', () => {
  const originalPlaywrightE2e = process.env.PLAYWRIGHT_E2E

  afterEach(() => {
    if (originalPlaywrightE2e === undefined) {
      delete process.env.PLAYWRIGHT_E2E
    } else {
      process.env.PLAYWRIGHT_E2E = originalPlaywrightE2e
    }
  })

  it('should return NEURAL FOT fee data when PLAYWRIGHT_E2E=1', () => {
    process.env.PLAYWRIGHT_E2E = '1'
    const fee = getE2eTokenFeeFixture(1, NEURAL)
    expect(fee).toEqual(
      expect.objectContaining({
        buyFeeBps: '400',
        sellFeeBps: '400',
        feeTakenOnTransfer: true,
      }),
    )
  })

  it('should return null when PLAYWRIGHT_E2E is not set', () => {
    delete process.env.PLAYWRIGHT_E2E
    expect(getE2eTokenFeeFixture(1, NEURAL)).toBeNull()
  })

  it('should return null for unknown tokens', () => {
    process.env.PLAYWRIGHT_E2E = '1'
    expect(getE2eTokenFeeFixture(1, '0x0000000000000000000000000000000000000001')).toBeNull()
  })
})
