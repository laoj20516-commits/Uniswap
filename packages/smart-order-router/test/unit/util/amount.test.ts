import { describe, expect, it } from '@jest/globals'
import { FeeAmount } from '@laotl5342/v3-sdk'
import { ChainId } from '@uniswap/sdk-core'

import { getApplicableV3FeeAmounts, parseFeeAmount, unparseFeeAmount } from '../../../src'

describe('amount', () => {
  it('validate FeeAmount enum helpers', async () => {
    // Check that all enumes can be unparsed and parsed.
    const feeAmountValues = Object.values(FeeAmount).filter((value) => typeof value === 'number')
    for (const feeAmount of feeAmountValues) {
      const feeAmountStr = unparseFeeAmount(feeAmount as FeeAmount)
      expect(feeAmountStr).toBeDefined()
      const feeAmountParsed = parseFeeAmount(feeAmountStr)
      expect(feeAmountParsed).toBeDefined()
    }

    // Check that we get expected fee amounts lists lengths
    expect(getApplicableV3FeeAmounts(ChainId.MAINNET).length).toEqual(4)
    expect(getApplicableV3FeeAmounts(ChainId.BASE).length).toEqual(7)
  })
})
