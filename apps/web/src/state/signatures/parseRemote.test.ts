import {
  MockExpiredUniswapXOrder,
  MockFilledUniswapXOrder,
  MockOpenUniswapXOrder,
  MockOpenUniswapXV3Order,
} from 'state/signatures/fixtures'
import { parseRemote } from 'state/signatures/parseRemote'
import { OrderActivity, SignatureType } from 'state/signatures/types'

describe('parseRemote', () => {
  it('should parse open UniswapX order', () => {
    const result = parseRemote(MockOpenUniswapXOrder as OrderActivity)
    expect(result).toMatchSnapshot()
  })
  it('should parse expired UniswapX order', () => {
    const result = parseRemote(MockExpiredUniswapXOrder as OrderActivity)
    expect(result).toMatchSnapshot()
  })
  it('should parse filledUniswapX order', () => {
    const result = parseRemote(MockFilledUniswapXOrder as OrderActivity)
    expect(result).toMatchSnapshot()
  })

  it('should parse DutchV3 order to SIGN_UNISWAPX_V3_ORDER', () => {
    const result = parseRemote(MockOpenUniswapXV3Order as OrderActivity)
    expect(result.type).toBe(SignatureType.SIGN_UNISWAPX_V3_ORDER)
  })

  it('should keep tiny rounded amounts by falling back to minimum unit', () => {
    const baseDetails = MockOpenUniswapXOrder.details as any
    const tinyAmountOrder = {
      ...MockOpenUniswapXOrder,
      details: {
        ...baseDetails,
        swapOrderType: 'DUTCH_V2',
        inputTokenQuantity: '0.0000001',
        outputTokenQuantity: '0.0000001',
        inputToken: {
          ...baseDetails.inputToken,
          decimals: 6,
        },
        outputToken: {
          ...baseDetails.outputToken,
          decimals: 6,
        },
      },
    } as OrderActivity

    const result = parseRemote(tinyAmountOrder)
    const swapInfo = result.swapInfo as any
    expect(swapInfo.inputCurrencyAmountRaw).toBe('1')
    expect(swapInfo.expectedOutputCurrencyAmountRaw).toBe('1')
    expect(swapInfo.minimumOutputCurrencyAmountRaw).toBe('1')
  })
})
