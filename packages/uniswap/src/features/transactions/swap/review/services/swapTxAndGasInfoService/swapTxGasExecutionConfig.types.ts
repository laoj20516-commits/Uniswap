import type { GasStrategy } from 'uniswap/src/data/tradingApi/types'
import type { UniverseChainId } from 'uniswap/src/features/chains/types'

/**
 * Inputs needed to build EVM swap instructions and gas strategies (classic / bridge / wrap).
 * Central type for swap tx+gas flows — hooks assemble this from context; pure builders can use it in tests.
 */
export interface SwapTxGasExecutionConfig {
  v4SwapEnabled: boolean
  activeGasStrategy: GasStrategy
  shadowGasStrategies: GasStrategy[]
  /** `undefined` while wallet EIP-5792 capabilities are still Unknown. */
  getCanBatchTransactions?: (chainId?: UniverseChainId) => boolean | undefined
}
