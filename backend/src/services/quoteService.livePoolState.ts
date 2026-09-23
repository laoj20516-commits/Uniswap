/**
 * Quote Service - Live Pool State from Chain
 *
 * 无论池子来自子图还是本地，都从链上读取当前池状态（sqrtPriceX96、liquidity / reserves），
 * 用于报价计算，保证报价为真实价格。
 */

import { Contract } from '@ethersproject/contracts'
import { getRpcProviderByChainIdForQuote } from '../utils/rpc.js'
import { resolveV2V3PoolContractAddress } from '../config/resolvePoolContractAddress.js'
import { UNISWAP_V3_POOL_STATE_ABI, UNISWAP_V2_PAIR_RESERVES_ABI } from '../constants/abis.js'
import { getLogger } from '../utils/logger.js'
import type { PoolInfo, V2PairFromSubgraph } from './quoteService.types.js'

/**
 * 从 PoolInfo.id 解析出 V3 池合约地址（42 字符）。
 * id 格式：chainId:0x...（冒号后为 40 字符即地址，或 bytes32-padded 64 字符 id 需查表）
 */
function getV3PoolAddress(chainId: number, poolId: string): string | null {
  return resolveV2V3PoolContractAddress(chainId, poolId)
}

/**
 * 从 V2 pair id 解析出合约地址（42 字符）。
 * 与 V3 一致：bytes32-padded 64 字符 poolId 通过 poolIdToAddress 解析。
 */
export function getV2PairAddress(chainId: number, pairId: string): string | null {
  return resolveV2V3PoolContractAddress(chainId, pairId)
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
  const provider = getRpcProviderByChainIdForQuote(chainId, false)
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
    const error = err instanceof Error ? err.message : String(err)
    // Put chainId/error in the message — Playwright diary printf omits unstructured meta.
    getLogger().warn(
      'quoteService.livePoolState',
      'refreshV3PoolStateFromChain',
      `RPC read failed for chainId=${chainId} pool=${pool.id?.slice(0, 42) ?? 'unknown'}; quote uses local pool state. error=${error}`,
      {
        chainId,
        poolId: pool.id?.slice(0, 42),
        error,
      },
    )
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
  const provider = getRpcProviderByChainIdForQuote(chainId, false)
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

/** Rank and cap pools for on-chain refresh (testable without RPC). */
export function selectPoolsForOnChainRefresh(
  pools: PoolsForRefresh,
  maxPools: number,
): PoolsForRefresh {
  const rankedV3 = [...pools.v3Pools].sort((a, b) => {
    const la = BigInt(a.liquidity ?? '0')
    const lb = BigInt(b.liquidity ?? '0')
    return la === lb ? 0 : la > lb ? -1 : 1
  })
  const rankedV2 = [...pools.v2Pools].sort((a, b) => {
    const ra = BigInt(a.reserve0 ?? '0') + BigInt(a.reserve1 ?? '0')
    const rb = BigInt(b.reserve0 ?? '0') + BigInt(b.reserve1 ?? '0')
    return ra === rb ? 0 : ra > rb ? -1 : 1
  })

  const selectedV3: PoolInfo[] = []
  const selectedV2: V2PairFromSubgraph[] = []
  for (const pool of rankedV3) {
    if (selectedV3.length + selectedV2.length >= maxPools) {
      break
    }
    selectedV3.push(pool)
  }
  for (const pair of rankedV2) {
    if (selectedV3.length + selectedV2.length >= maxPools) {
      break
    }
    selectedV2.push(pair)
  }
  return { v3Pools: selectedV3, v2Pools: selectedV2 }
}

/**
 * 将所有 V3/V2 池的报价用状态从链上刷新，保证报价使用真实价格。
 * 无论池子来自子图还是本地，都会用链上当前状态覆盖。
 */
export async function refreshPoolsStateFromChain(chainId: number, pools: PoolsForRefresh): Promise<void> {
  const {
    getQuotePoolRefreshConcurrency,
    getQuotePoolRefreshMaxPools,
  } = await import('./config/quoteDataSourceConfig.js')
  const concurrency = getQuotePoolRefreshConcurrency()
  const maxPools = getQuotePoolRefreshMaxPools()
  const selected = selectPoolsForOnChainRefresh(pools, maxPools)

  const tasks = [
    ...selected.v3Pools.map((p) => () => refreshV3PoolStateFromChain(chainId, p)),
    ...selected.v2Pools.map((p) => () => refreshV2PoolStateFromChain(chainId, p)),
  ]
  await runWithConcurrency(tasks, concurrency)
}

async function runWithConcurrency(tasks: Array<() => Promise<void>>, concurrency: number): Promise<void> {
  if (tasks.length === 0) {
    return
  }
  const workers = Math.min(concurrency, tasks.length)
  let next = 0
  await Promise.all(
    Array.from({ length: workers }, async () => {
      for (;;) {
        const index = next++
        if (index >= tasks.length) {
          return
        }
        await tasks[index]()
      }
    }),
  )
}
