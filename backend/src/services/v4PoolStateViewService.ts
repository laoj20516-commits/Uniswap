/**
 * V4 pool on-chain reads via StateView — aligned with smart-order-router V4PoolProvider.
 * @see packages/smart-order-router/src/providers/v4/pool-provider.ts
 */
import { Contract } from '@ethersproject/contracts'
import type { JsonRpcProvider } from '@ethersproject/providers'
import { STATE_VIEW_ADDRESSES } from '@uniswap/smart-order-router'
import { v4PoolHumanPricesFromSqrtPriceX96 } from '@laotl5342/subgraph-math'
import { withAnvilE2eLocalRpcGate } from '../utils/anvilE2eLocalRpcGate.js'
import { withRpcOperationTimeout } from '../utils/rpcOperationTimeout.js'
import { getRpcProviderByChainId, withQuoteRpcFallback } from '../utils/rpc.js'
import { getQuoteSubgraphQueryTimeoutMs } from './config/quoteSubgraphConfig.js'
import { shouldPreferLiveRpcForQuotes } from './config/quoteDataSourceConfig.js'
import { getLogger } from '../utils/logger.js'

const STATE_VIEW_ABI = [
  'function getSlot0(bytes32 poolId) view returns (uint160 sqrtPriceX96, int24 tick, uint24 protocolFee, uint24 lpFee)',
  'function getLiquidity(bytes32 poolId) view returns (uint128 liquidity)',
] as const

/** Cap StateView eth_call; live RPC for quote may be slower than Anvil. */
export const STATE_VIEW_RPC_TIMEOUT_MS = 8_000

/**
 * Fail-fast budget for quote-path multi-fee discovery (subgraph empty → probe 100/500/3000/10000).
 * Same knob as quote subgraph timeout so tier-C fail-fast stays one place.
 * Applied once around slot0+liquidity (not stacked per eth_call).
 */
export function getStateViewFeeDiscoveryTimeoutMs(): number {
  return getQuoteSubgraphQueryTimeoutMs()
}

export type V4StateViewReadOptions = {
  /** Override eth_call race budget (ms) for the whole read (slot0-only or slot0+liquidity). */
  timeoutMs?: number
}

function getStateViewProvider(chainId: number) {
  // Non-quote path (legacy): wallet/fork provider. Quote path uses withQuoteRpcFallback instead.
  return getRpcProviderByChainId(chainId)
}

export interface V4PoolStateViewSlot0 {
  sqrtPriceX96: string
  tick: number
  protocolFee: number
  lpFee: number
}

export interface V4PoolStateViewData {
  slot0: V4PoolStateViewSlot0
  liquidity: string
}

/** Normalize V4 pool id to bytes32 (0x + 64 hex). */
export function normalizeV4PoolIdBytes32(poolId: string): string | null {
  const trimmed = poolId.trim().toLowerCase()
  if (!/^0x[0-9a-f]{64}$/.test(trimmed)) {
    return null
  }
  return trimmed
}

function parseSlot0Result(result: unknown): V4PoolStateViewSlot0 | null {
  if (result == null || typeof result !== 'object') {
    return null
  }
  const row = result as Record<string | number, unknown>
  const sqrtRaw = row.sqrtPriceX96 ?? row[0]
  const tickRaw = row.tick ?? row[1]
  const protocolFeeRaw = row.protocolFee ?? row[2]
  const lpFeeRaw = row.lpFee ?? row[3]
  if (sqrtRaw == null) {
    return null
  }
  const sqrtPriceX96 =
    typeof sqrtRaw === 'object' && sqrtRaw !== null && 'toString' in sqrtRaw
      ? String((sqrtRaw as { toString: () => string }).toString())
      : String(sqrtRaw)
  if (!sqrtPriceX96 || sqrtPriceX96 === '0') {
    return null
  }
  const tick = typeof tickRaw === 'number' ? tickRaw : Number(tickRaw)
  const protocolFee = typeof protocolFeeRaw === 'number' ? protocolFeeRaw : Number(protocolFeeRaw)
  const lpFee = typeof lpFeeRaw === 'number' ? lpFeeRaw : Number(lpFeeRaw)
  return {
    sqrtPriceX96,
    tick: Number.isFinite(tick) ? tick : 0,
    protocolFee: Number.isFinite(protocolFee) ? protocolFee : 0,
    lpFee: Number.isFinite(lpFee) ? lpFee : 0,
  }
}

function parseLiquidityResult(result: unknown): string | null {
  if (result == null) {
    return null
  }
  if (typeof result === 'object' && 'toString' in result) {
    const value = String((result as { toString: () => string }).toString())
    return value.length > 0 ? value : null
  }
  const value = String(result)
  return value.length > 0 ? value : null
}

function resolveReadTimeoutMs(options?: V4StateViewReadOptions): number {
  if (typeof options?.timeoutMs === 'number' && options.timeoutMs > 0) {
    return options.timeoutMs
  }
  return STATE_VIEW_RPC_TIMEOUT_MS
}

async function readSlot0Raw(
  provider: JsonRpcProvider,
  stateViewAddress: string,
  normalizedPoolId: string,
): Promise<V4PoolStateViewSlot0 | null> {
  const contract = new Contract(stateViewAddress, STATE_VIEW_ABI, provider)
  return parseSlot0Result(await contract.getSlot0(normalizedPoolId))
}

async function readLiquidityRaw(
  provider: JsonRpcProvider,
  stateViewAddress: string,
  normalizedPoolId: string,
): Promise<string | null> {
  const contract = new Contract(stateViewAddress, STATE_VIEW_ABI, provider)
  return parseLiquidityResult(await contract.getLiquidity(normalizedPoolId))
}

/**
 * Fetch current V4 pool slot0 + liquidity from StateView (same contract SOR uses for routing).
 * One race budget covers both eth_calls (avoid stacking timeoutMs on slot0 then liquidity).
 */
export async function fetchV4PoolStateFromStateView(
  chainId: number,
  poolId: string,
  options?: V4StateViewReadOptions,
): Promise<V4PoolStateViewData | null> {
  const timeoutMs = resolveReadTimeoutMs(options)
  const normalizedPoolId = normalizeV4PoolIdBytes32(poolId)
  const stateViewAddress = STATE_VIEW_ADDRESSES[chainId]
  if (!normalizedPoolId || !stateViewAddress) {
    return null
  }

  try {
    return await withAnvilE2eLocalRpcGate(async () => {
      const readFull = async (provider: JsonRpcProvider): Promise<V4PoolStateViewData> => {
        const slot0 = await readSlot0Raw(provider, stateViewAddress, normalizedPoolId)
        if (!slot0) {
          throw new Error('StateView getSlot0 returned empty/uninitialized')
        }
        const liquidity = await readLiquidityRaw(provider, stateViewAddress, normalizedPoolId)
        if (!liquidity || liquidity === '0') {
          throw new Error('StateView getLiquidity returned empty')
        }
        return { slot0, liquidity }
      }

      const bounded = (provider: JsonRpcProvider) =>
        withRpcOperationTimeout(readFull(provider), timeoutMs, 'StateView getState')

      if (shouldPreferLiveRpcForQuotes()) {
        return await withQuoteRpcFallback(chainId, bounded)
      }

      const provider = getStateViewProvider(chainId)
      if (!provider) {
        return null
      }
      try {
        return await bounded(provider)
      } catch {
        return null
      }
    })
  } catch (error) {
    getLogger().debug('v4PoolStateViewService: StateView getState failed', {
      chainId,
      poolId: normalizedPoolId,
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

/**
 * Slot0-only StateView read for LP liquidity sizing (does not require non-zero liquidity).
 */
export async function fetchV4PoolSlot0FromStateView(
  chainId: number,
  poolId: string,
  options?: V4StateViewReadOptions,
): Promise<V4PoolStateViewSlot0 | null> {
  const timeoutMs = resolveReadTimeoutMs(options)
  const normalizedPoolId = normalizeV4PoolIdBytes32(poolId)
  if (!normalizedPoolId) {
    return null
  }

  const stateViewAddress = STATE_VIEW_ADDRESSES[chainId]
  if (!stateViewAddress) {
    getLogger().debug('v4PoolStateViewService: No StateView address for chain', { chainId })
    return null
  }

  try {
    return await withAnvilE2eLocalRpcGate(async () => {
      const bounded = async (provider: JsonRpcProvider) => {
        const parsed = await withRpcOperationTimeout(
          readSlot0Raw(provider, stateViewAddress, normalizedPoolId).then((slot0) => {
            if (!slot0) {
              throw new Error('StateView getSlot0 returned empty/uninitialized')
            }
            return slot0
          }),
          timeoutMs,
          'StateView getSlot0',
        )
        return parsed
      }

      if (shouldPreferLiveRpcForQuotes()) {
        return await withQuoteRpcFallback(chainId, bounded)
      }

      const provider = getStateViewProvider(chainId)
      if (!provider) {
        getLogger().debug('v4PoolStateViewService: No RPC provider for chain', { chainId })
        return null
      }
      try {
        return await bounded(provider)
      } catch {
        return null
      }
    })
  } catch (error) {
    getLogger().debug('v4PoolStateViewService: StateView getSlot0 failed', {
      chainId,
      poolId: normalizedPoolId,
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

/** Human-readable token0/token1 prices from on-chain sqrtPriceX96 (GraphQL TimestampedPoolPrice fields). */
export async function fetchV4PoolSpotPricesFromStateView(
  chainId: number,
  poolId: string,
  decimalsToken0: number,
  decimalsToken1: number,
): Promise<{ token0Price: number; token1Price: number } | null> {
  const state = await fetchV4PoolStateFromStateView(chainId, poolId)
  if (!state?.slot0.sqrtPriceX96) {
    return null
  }
  try {
    const { token0Price, token1Price } = v4PoolHumanPricesFromSqrtPriceX96(
      state.slot0.sqrtPriceX96,
      decimalsToken0,
      decimalsToken1,
      { maxFractionDigits: 18 },
    )
    const t0 = Number(token0Price)
    const t1 = Number(token1Price)
    if (!Number.isFinite(t0) || !Number.isFinite(t1) || t0 <= 0 || t1 <= 0) {
      return null
    }
    return { token0Price: t0, token1Price: t1 }
  } catch {
    return null
  }
}
