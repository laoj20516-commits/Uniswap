import { useCreateSwapExecutionCallbacks } from 'wallet/src/features/transactions/swap/hooks/useCreateSwapExecutionCallbacks'
import {
  renderSwapHookAndFlush,
  rerenderSwapHookAndFlush,
} from 'wallet/src/features/transactions/swap/test/swapHookTestUtils'

describe(useCreateSwapExecutionCallbacks, () => {
  it('should return a factory that wires wallet swap and wrap callbacks', async () => {
    const { result } = await renderSwapHookAndFlush(() => useCreateSwapExecutionCallbacks())

    const executionCallbacks = result.current()
    expect(typeof executionCallbacks.swapCallback).toBe('function')
    expect(typeof executionCallbacks.wrapCallback).toBe('function')
  })

  it('should return the same swap and wrap callbacks from repeated factory invocations', async () => {
    const { result } = await renderSwapHookAndFlush(() => useCreateSwapExecutionCallbacks())

    const firstInvocation = result.current()
    const secondInvocation = result.current()

    expect(firstInvocation.swapCallback).toBe(secondInvocation.swapCallback)
    expect(firstInvocation.wrapCallback).toBe(secondInvocation.wrapCallback)
  })

  it('should keep a stable factory after portfolio balances finish loading', async () => {
    const { result, rerender } = await renderSwapHookAndFlush(() =>
      useCreateSwapExecutionCallbacks(),
    )

    const initialFactory = result.current
    await rerenderSwapHookAndFlush(rerender)
    expect(result.current).toBe(initialFactory)
  })
})
