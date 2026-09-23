import type { Routing } from 'uniswap/src/data/tradingApi/__generated__'
import type { AccountMeta } from 'uniswap/src/features/accounts/types'
import type { ApprovalTxInfo } from 'uniswap/src/features/transactions/swap/contexts/hooks/useTokenApprovalInfo'
import type { DerivedSwapInfo } from 'uniswap/src/features/transactions/swap/types/derivedSwapInfo'
import type { SwapTxAndGasInfo } from 'uniswap/src/features/transactions/swap/types/swapTxAndGasInfo'
import type { Trade } from 'uniswap/src/features/transactions/swap/types/trade'

export type SwapTxAndGasInfoParameters<T extends Trade | undefined> = {
  account?: AccountMeta
  derivedSwapInfo: DerivedSwapInfo
  trade: T
  approvalTxInfo: ApprovalTxInfo
  /**
   * When true, EVM instructions use `/v1/swap_5792` (atomic batch). Must be part of the React Query
   * key so a legacy `/v1/swap` cache entry is not reused after wallet capabilities flip on.
   */
  canBatchTransactions?: boolean
  /**
   * True while `getCanBatchTransactions` is still `undefined` (capabilities Unknown).
   * Swap instruction fetches must wait — otherwise a legacy `/v1/swap` races ahead of `/v1/swap_5792`.
   */
  isBatchingCapabilityPending?: boolean
  /**
   * EIP-7702 delegate implementation for the active swap chain. When set, instructions use
   * `/v1/swap_7702`. Must be part of the React Query key so a legacy `/v1/swap` entry is not reused
   * after Redux delegation lands.
   */
  swapDelegationAddress?: string
}

export interface SwapTxAndGasInfoService<T extends Trade | undefined> {
  getSwapTxAndGasInfo: (ctx: SwapTxAndGasInfoParameters<T>) => Promise<SwapTxAndGasInfo>
}

export type RoutingServicesMap = { [K in Routing]: SwapTxAndGasInfoService<Trade & { routing: K }> }

export function createSwapTxAndGasInfoService(ctx: {
  services: RoutingServicesMap
}): SwapTxAndGasInfoService<Trade | undefined> {
  function getServiceForTrade<T extends Trade>(trade: T): SwapTxAndGasInfoService<T> {
    const service = ctx.services[trade.routing]
    if (!service) {
      throw new Error(`Unsupported routing: ${trade.routing}`)
    }
    return service as SwapTxAndGasInfoService<T>
  }

  const service: SwapTxAndGasInfoService<Trade | undefined> = {
    async getSwapTxAndGasInfo(params) {
      const { trade } = params
      if (!trade) {
        throw new Error('Trade is undefined')
      }

      return getServiceForTrade(trade).getSwapTxAndGasInfo({ ...params, trade })
    },
  }

  return service
}
