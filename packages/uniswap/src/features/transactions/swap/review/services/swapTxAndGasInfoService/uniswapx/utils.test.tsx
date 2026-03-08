import { processUniswapXResponse } from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/uniswapx/utils'

describe('processUniswapXResponse', () => {
  it('should return zero gas fee and permitData for UniswapX (no wrap flow)', () => {
    const permitData = { fakePermitField: 'hi' }

    const result = processUniswapXResponse({
      permitData,
    })

    expect(result).toEqual({
      gasFeeResult: {
        value: '0',
        displayValue: '0',
        error: null,
        isLoading: false,
      },
      gasEstimate: {},
      txRequests: undefined,
      swapRequestArgs: undefined,
      permitData,
    })
  })
})
