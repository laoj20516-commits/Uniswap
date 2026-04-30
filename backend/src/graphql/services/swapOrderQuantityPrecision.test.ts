import { describe, expect, it } from '@jest/globals'
import { normalizeSwapOrderQuantitiesInInterfaceResponse } from './swapOrderQuantityPrecision.js'

describe('normalizeSwapOrderQuantitiesInInterfaceResponse', () => {
  it('normalizes rounded zero swap-order quantities for high-decimal tokens', () => {
    const body = {
      data: {
        portfolios: [
          {
            assetActivities: [
              {
                details: {
                  __typename: 'SwapOrderDetails',
                  swapOrderType: 'DUTCH_V3',
                  inputTokenQuantity: '0.000000',
                  outputTokenQuantity: '0.000000',
                  inputToken: { decimals: 18 },
                  outputToken: { decimals: 8 },
                },
              },
            ],
          },
        ],
      },
    }

    const normalized = normalizeSwapOrderQuantitiesInInterfaceResponse(body)
    const details = normalized.data.portfolios[0].assetActivities[0].details

    expect(details.inputTokenQuantity).toBe('0.000000000000000001')
    expect(details.outputTokenQuantity).toBe('0.00000001')
  })

  it('keeps quantity unchanged for non-swap objects or low-decimal tokens', () => {
    const body = {
      data: {
        unrelated: {
          inputTokenQuantity: '0.000000',
          inputToken: { decimals: 18 },
        },
        details: {
          __typename: 'SwapOrderDetails',
          swapOrderType: 'DUTCH_V2',
          inputTokenQuantity: '0.000000',
          outputTokenQuantity: '0.000000',
          inputToken: { decimals: 6 },
          outputToken: { decimals: 6 },
        },
      },
    }

    const normalized = normalizeSwapOrderQuantitiesInInterfaceResponse(body)

    expect(normalized.data.unrelated.inputTokenQuantity).toBe('0.000000')
    expect(normalized.data.details.inputTokenQuantity).toBe('0.000000')
    expect(normalized.data.details.outputTokenQuantity).toBe('0.000000')
  })
})

