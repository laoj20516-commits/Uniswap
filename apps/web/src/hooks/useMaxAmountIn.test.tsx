import { useMaxAmountIn } from 'hooks/useMaxAmountIn'
import { TEST_ALLOWED_SLIPPAGE, TEST_TRADE_EXACT_INPUT } from 'test-utils/constants'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'

describe('useMaxAmountIn', () => {
  it('returns undefined for an undefined trade', async () => {
    const { result } = await renderHookAndFlush(() => useMaxAmountIn(undefined, TEST_ALLOWED_SLIPPAGE))
    expect(result.current).toEqual(undefined)
  })

  it('returns the expected value calculated using the exact-input trade and the given slippage', async () => {
    const { result } = await renderHookAndFlush(() =>
      useMaxAmountIn(TEST_TRADE_EXACT_INPUT, TEST_ALLOWED_SLIPPAGE),
    )
    const expectedResult = TEST_TRADE_EXACT_INPUT.maximumAmountIn(TEST_ALLOWED_SLIPPAGE)
    expect(result.current?.toExact()).toEqual(expectedResult?.toExact())
  })
})
