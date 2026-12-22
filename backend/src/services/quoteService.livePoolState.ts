/**
 * Quote Service - Live Pool State from Chain
 *
 * 无论池子来自子图还是本地，都从链上读取当前池状态（sqrtPriceX96、liquidity / reserves），
 * 用于报价计算，保证报价为真实价格。
 */

import { Contract } from '@ethersproject/contracts'
import { getRpcProviderByChainId } from '../utils/rpc.js'
import { getPoolIdToAddressMap } from '../graphql/services/localDataService.js'
import { UNISWAP_V3_POOL_STATE_ABI, UNISWAP_V2_PAIR_RESERVES_ABI } from '../constants/abis.js'
import { getLogger } from '../utils/logger.js'
import type { PoolInfo, V2PairFromSubgraph } from './quoteService.types.js'

function normalizePoolId64(poolId: string): string | null {
  const t = poolId.trim().toLowerCase()
  if (/^0x[a-f0-9]{64}$/.test(t)) {return t}
  if (/^0x[a-f0-9]{62}$/.test(t)) {return '0x00' + t.slice(2)}
  return null
}

/**
 * 从 PoolInfo.id 解析出 V3 池合约地址（42 字符）。
 * id 格式：chainId:0x...（冒号后为 40 字符即地址，或 64 字符即 poolId 需查表）
 */
function getV3PoolAddress(chainId: number, poolId: string): string | null {
  const part = poolId.includes(':') ? poolId.split(':')[1]?.trim() : poolId.trim()
  if (!part || !part.startsWith('0x')) {return null}
  const lower = part.toLowerCase()
  if (/^0x[a-f0-9]{40}$/.test(lower)) {return lower}
  const id64 = normalizePoolId64(part)
  if (id64) {
    const map = getPoolIdToAddressMap(chainId)
    return map[id64] ?? null
  }
  return null
}

/**
 * 从 V2 pair id 解析出合约地址（42 字符）。
 */
function getV2PairAddress(_chainId: number, pairId: string): string | null {
  const part = pairId.includes(':') ? pairId.split(':')[1]?.trim() : pairId.trim()
  if (!part || !part.startsWith('0x')) {return null}
  const lower = part.toLowerCase()
  if (/^0x[a-f0-9]{40}$/.test(lower)) {return lower}
  return null
}

/**
 * 从链上读取 V3 池的 slot0 和 liquidity，更新 pool 的 sqrtPrice、liquidity。
 * 失败时保留原值，不抛错。
 */
export async function refreshV3PoolStateFromChain(chainId: number, pool: PoolInfo): Promise<void> {
  if (process.env.USE_LOCAL_ONLY === 'true') {
    return
  }
  const address = pool.poolAddress ?? getV3PoolAddress(chainId, pool.id)
  if (!address) {
    getLogger().debug('quoteService.livePoolState', 'refreshV3PoolStateFromChain', 'No pool address for id (add pool.address in unifiedDataSource or poolIdToAddress)', {
      chainId,
      poolIdLen: pool.id?.length,
      idPrefix: pool.id?.slice(0, 20),
    })
    return
  }
  const provider = getRpcProviderByChainId(chainId, false)
  if (!provider) {
    getLogger().warn('quoteService.livePoolState', 'refreshV3PoolStateFromChain', 'No RPC provider for chainId; quote uses local pool state. Set RPC_URL or MAINNET_RPC_URL in .env.defaults', { chainId })
    return
  }
  try {
    const contract = new Contract(address, UNISWAP_V3_POOL_STATE_ABI, provider)
    const [slot0, liquidity] = await Promise.all([contract.slot0(), contract.liquidity()])
    pool.sqrtPrice = slot0.sqrtPriceX96.toString()
    pool.liquidity = liquidity.toString()
    getLogger().debug('quoteService.livePoolState', 'refreshV3PoolStateFromChain', 'Refreshed from chain', {
      chainId,
      poolId: pool.id,
      sqrtPrice: pool.sqrtPrice.slice(0, 30),
    })
  } catch (err) {
    getLogger().warn('quoteService.livePoolState', 'refreshV3PoolStateFromChain', 'RPC read failed, quote uses local pool state. Check RPC URL and network.', {
      chainId,
      poolId: pool.id?.slice(0, 42),
      error: err instanceof Error ? err.message : String(err),
    })
  }
}

/**
 * 从链上读取 V2 pair 的 getReserves，更新 pair 的 reserve0、reserve1。
 */
export async function refreshV2PoolStateFromChain(chainId: number, pair: V2PairFromSubgraph): Promise<void> {
  if (process.env.USE_LOCAL_ONLY === 'true') {
    return
  }
  const address = getV2PairAddress(chainId, pair.id)
  if (!address) {
    getLogger().debug('quoteService.livePoolState', 'refreshV2PoolStateFromChain', 'No pair address for id', {
      chainId,
      pairId: pair.id,
    })
    return
  }
  const provider = getRpcProviderByChainId(chainId, false)
  if (!provider) {
    getLogger().warn('quoteService.livePoolState', 'refreshV2PoolStateFromChain', 'No RPC provider for chainId', { chainId })
    return
  }
  try {
    const contract = new Contract(address, UNISWAP_V2_PAIR_RESERVES_ABI, provider)
    const reserves = await contract.getReserves()
    pair.reserve0 = reserves.reserve0.toString()
    pair.reserve1 = reserves.reserve1.toString()
    getLogger().debug('quoteService.livePoolState', 'refreshV2PoolStateFromChain', 'Refreshed from chain', {
      chainId,
      pairId: pair.id,
    })
  } catch (err) {
    getLogger().debug('quoteService.livePoolState', 'refreshV2PoolStateFromChain', 'RPC read failed', {
      chainId,
      pairId: pair.id,
      error: err instanceof Error ? err.message : String(err),
    })
  }
}

export interface PoolsForRefresh {
  v3Pools: PoolInfo[]
  v2Pools: V2PairFromSubgraph[]
}

/**
 * 将所有 V3/V2 池的报价用状态从链上刷新，保证报价使用真实价格。
 * 无论池子来自子图还是本地，都会用链上当前状态覆盖。
 */
export async function refreshPoolsStateFromChain(chainId: number, pools: PoolsForRefresh): Promise<void> {
  const v3 = pools.v3Pools.map((p) => refreshV3PoolStateFromChain(chainId, p))
  const v2 = pools.v2Pools.map((p) => refreshV2PoolStateFromChain(chainId, p))
  await Promise.all([...v3, ...v2])
}
