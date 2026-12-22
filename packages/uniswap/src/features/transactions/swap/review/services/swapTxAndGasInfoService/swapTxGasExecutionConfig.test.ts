import { DEFAULT_GAS_STRATEGY } from 'uniswap/src/features/gas/hooks'
import { createSwapTxGasExecutionConfig } from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/swapTxGasExecutionConfig'

describe('createSwapTxGasExecutionConfig', () => {
  it('should return a shallow copy so callers can treat the result as immutable config', () => {
    const input = {
      v4SwapEnabled: true,
      activeGasStrategy: DEFAULT_GAS_STRATEGY,
      shadowGasStrategies: [] as (typeof DEFAULT_GAS_STRATEGY)[],
      getCanBatchTransactions: (): boolean => true,
    }
    const result = createSwapTxGasExecutionConfig(input)
    expect(result).toEqual(input)
    expect(result).not.toBe(input)
  })
})
