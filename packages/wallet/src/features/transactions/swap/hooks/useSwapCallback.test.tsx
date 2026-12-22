import { useSwapCallback } from 'wallet/src/features/transactions/swap/hooks/useSwapCallback'
import {
  renderSwapHookAndFlush,
  rerenderSwapHookAndFlush,
} from 'wallet/src/features/transactions/swap/test/swapHookTestUtils'

describe(useSwapCallback, () => {
  it('should keep a stable callback reference after portfolio balances finish loading', async () => {
    const { result, rerender } = await renderSwapHookAndFlush(() => useSwapCallback())

    const initialCallback = result.current
    await rerenderSwapHookAndFlush(rerender)
    expect(result.current).toBe(initialCallback)
  })
})
