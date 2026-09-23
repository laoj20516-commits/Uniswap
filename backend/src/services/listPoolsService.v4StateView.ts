/**
 * ListPools V4 on-chain discovery via StateView.
 *
 * When local + subgraph return no V4 rows for an exact token pair + fee (+ hooks),
 * compute PoolKey → poolId and read slot0/liquidity from StateView — same source
 * SOR / LP services use. Returns a Create-compatible Pool protobuf (sqrtPriceX96,
 * tick, liquidity, tickSpacing, hooks, poolId).
 */

import {
  Pool,
  ProtocolVersion,
  Hook,
} from '@uniswap/client-pools/dist/pools/v1/types_pb.js'
import {
  getChainFromChainId,
  NATIVE_ADDRESS_FOR_TRADING_API,
} from '../constants/chainAddresses.js'
import { isNativeTokenAddress } from '../graphql/utils/validation.js'
import { getLogger } from '../utils/logger.js'
import { computeV4PoolIdFromPoolKey, resolveV4TickSpacingFromPoolId } from './v4PoolKeyUtils.js'
import { fetchV4PoolStateFromStateView } from './v4PoolStateViewService.js'
import { getTickAtSqrtRatioX96Safe } from './quoteService.calculations.js'

const ZERO_ADDRESS = NATIVE_ADDRESS_FOR_TRADING_API

export type ListPoolsV4StateViewLookup = {
  chainId: number
  token0: string
  token1: string
  fee: number
  hooks?: string
  tickSpacing?: number
  /** Forwarded to StateView eth_call race (quote fee-discovery uses a shorter budget). */
  timeoutMs?: number
}

function resolveV4PoolCurrency(chainId: number, address: string): string {
  if (!address) {
    return ZERO_ADDRESS
  }
  const chain = getChainFromChainId(chainId)
  if (chain && isNativeTokenAddress(address, chain)) {
    return ZERO_ADDRESS
  }
  return address.trim().toLowerCase()
}

function sortV4PoolCurrencies(
  addr0: string,
  addr1: string,
): { currency0: string; currency1: string } {
  const a = addr0.toLowerCase()
  const b = addr1.toLowerCase()
  return a <= b
    ? { currency0: a, currency1: b }
    : { currency0: b, currency1: a }
}

function normalizeHooks(hooks: string | undefined): string {
  if (!hooks || hooks.trim() === '') {
    return ZERO_ADDRESS
  }
  return hooks.trim().toLowerCase()
}

/**
 * Resolve one initialized V4 pool from StateView for ListPools (pair + fee path).
 * Returns null when the pool is uninitialized or RPC/StateView is unavailable.
 */
export async function fetchV4PoolFromStateViewForListPools(
  lookup: ListPoolsV4StateViewLookup,
): Promise<Pool | null> {
  const fee = lookup.fee
  if (!Number.isFinite(fee) || fee <= 0) {
    return null
  }

  const currencyA = resolveV4PoolCurrency(lookup.chainId, lookup.token0)
  const currencyB = resolveV4PoolCurrency(lookup.chainId, lookup.token1)
  if (currencyA === currencyB) {
    return null
  }

  const { currency0, currency1 } = sortV4PoolCurrencies(currencyA, currencyB)
  const hooks = normalizeHooks(lookup.hooks)
  const tickSpacing =
    typeof lookup.tickSpacing === 'number' && lookup.tickSpacing > 0
      ? lookup.tickSpacing
      : resolveV4TickSpacingFromPoolId({
          currency0,
          currency1,
          fee,
          hooks,
          poolId: null,
        })

  const poolId = computeV4PoolIdFromPoolKey({
    currency0,
    currency1,
    fee,
    tickSpacing,
    hooks,
  })

  // Omit options when unset — keep the two-arg StateView contract (ListPools / SOR parity).
  // Quote fee-discovery passes timeoutMs; never forward an explicit `undefined` third arg.
  const state =
    lookup.timeoutMs != null && lookup.timeoutMs > 0
      ? await fetchV4PoolStateFromStateView(lookup.chainId, poolId, { timeoutMs: lookup.timeoutMs })
      : await fetchV4PoolStateFromStateView(lookup.chainId, poolId)
  if (!state) {
    getLogger().debug('ListPools V4 StateView: pool not initialized or unavailable', {
      chainId: lookup.chainId,
      poolId,
      fee,
      tickSpacing,
      hooks,
    })
    return null
  }

  const pool = new Pool()
  const anyPool = pool as unknown as Record<string, unknown>
  anyPool.poolId = poolId.toLowerCase()
  anyPool.token0 = currency0
  anyPool.token1 = currency1
  // Prefer tick derived from on-chain sqrt (slot0 can theoretically desync in bad RPC responses).
  const sqrt = state.slot0.sqrtPriceX96
  anyPool.sqrtPriceX96 = sqrt
  anyPool.tick = getTickAtSqrtRatioX96Safe(String(sqrt ?? '')) ?? state.slot0.tick
  anyPool.liquidity = state.liquidity
  anyPool.fee = fee
  anyPool.tickSpacing = tickSpacing
  anyPool.protocolVersion = ProtocolVersion.V4
  anyPool.chainId = lookup.chainId
  anyPool.isDynamicFee = false
  anyPool.totalLiquidityUsd = '0'
  anyPool.apr = 0
  anyPool.boostedApr = 0
  anyPool.totalApr = 0
  anyPool.hooks = new Hook({ address: hooks })

  getLogger().debug('ListPools V4 StateView: resolved pool', {
    chainId: lookup.chainId,
    poolId,
    fee,
    tickSpacing,
    tick: anyPool.tick,
    hasSqrt: Boolean(state.slot0.sqrtPriceX96),
    liquidity: state.liquidity,
  })

  return pool
}
