/**
 * Get Pool Service - External Subgraph
 *
 * 单池查询：在本地 getLocalPool 未命中时，与 listPools 同源使用 createChainApolloClient + poolQueries，
 * 供 ConnectRPC getPoolService 回退。
 *
 * V4：GET_V4_POOL_QUERY 与 GET_V4_POOL_REWARDS_QUERY 并行；将 activeRewardsCampaign / rewardsCampaigns 的 boostedApr
 * 写入 Pool.boostedApr 与 Pool.totalApr（与本地 LocalPoolDataSource.rewardsCampaign 语义对齐）。
 */

import {
  Hook,
  Pool,
  ProtocolVersion as PoolsProtocolVersion,
} from '@uniswap/client-pools/dist/pools/v1/types_pb.js'
import { getChainFromChainId, isTestnetChainId } from '../../constants/chainAddresses.js'
import type { GetPoolConfig } from '../../services/config/getPoolConfig.js'
import { resolveV3TickSpacingFromFee } from '../../services/v3TickSpacing.js'
import { resolveV4TickSpacingFromPoolId } from '../../services/v4PoolKeyUtils.js'
import { ProtocolVersion as ProtocolVersionEnum } from '../../types/graphql.js'
import { getLogger } from '../../utils/logger.js'
import type { ChainApolloClientOptions } from '../chainApolloClientOptionsFromContext.js'
import { createChainApolloClient } from '../client.js'
import {
  GET_POOL_QUERY,
  GET_V4_POOL_QUERY,
  GET_V4_POOL_REWARDS_QUERY,
} from '../queries/poolQueries.js'
import { retryWithBackoff } from '../utils/retry.js'
import { AddressValidator } from '../utils/validation.js'

interface SubgraphTokenRef {
  id: string
  symbol?: string | null
  name?: string | null
  decimals?: string | number | null
}

interface SubgraphV3PoolEntity {
  id: string
  feeTier?: string | number | null
  token0: SubgraphTokenRef | null
  token1: SubgraphTokenRef | null
  liquidity?: string | null
  sqrtPrice?: string | null
  tick?: string | number | null
  totalValueLockedUSD?: string | null
}

interface SubgraphV4PoolEntity extends SubgraphV3PoolEntity {
  tickSpacing?: string | number | null
  hooks?: string | null
}

/** GET_V4_POOL_REWARDS_QUERY 返回的 pool 片段（activeRewardsCampaign + rewardsCampaigns 兜底） */
interface SubgraphV4RewardsCampaign {
  boostedApr?: string | number | null
}

interface SubgraphV4PoolRewardsEntity {
  id: string
  activeRewardsCampaign?: SubgraphV4RewardsCampaign | null
  rewardsCampaigns?: SubgraphV4RewardsCampaign[]
}

function extractNumericValue(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return '0'
  }
  if (typeof value === 'number') {
    if (isNaN(value) || !isFinite(value)) {
      return '0'
    }
    return value.toString()
  }
  if (typeof value === 'string') {
    const numValue = parseFloat(value)
    if (isNaN(numValue) || !isFinite(numValue)) {
      return '0'
    }
    return value
  }
  if (typeof value === 'object' && value !== null && 'value' in value) {
    return extractNumericValue((value as { value: unknown }).value)
  }
  return '0'
}

function convertFeeTierToFeeBips(feeTier: string | number | null | undefined): number {
  if (feeTier === null || feeTier === undefined) {
    return 0
  }
  const feeTierValue = typeof feeTier === 'number' ? feeTier : parseFloat(String(feeTier))
  if (isNaN(feeTierValue) || !isFinite(feeTierValue)) {
    return 0
  }
  const bips = feeTierValue < 1 ? Math.round(feeTierValue * 10000) : Math.round(feeTierValue)
  if (bips < 0 || bips > 0xffffffff) {
    return 0
  }
  return bips
}

function parseTick(value: unknown): number {
  if (value === null || value === undefined) {
    return 0
  }
  const n = typeof value === 'number' ? value : parseInt(String(value), 10)
  if (isNaN(n) || !isFinite(n)) {
    return 0
  }
  const clamped = Math.max(-0x80000000, Math.min(0x7fffffff, n))
  return clamped | 0
}

function parseTickSpacing(value: unknown): number {
  return parseTick(value)
}

const ADDR_40 = /^0x[a-fA-F0-9]{40}$/

function isValidV3PoolId(id: string, config: GetPoolConfig): boolean {
  if (!config.enableValidation) {
    return true
  }
  return ADDR_40.test(id)
}

function isValidV4PoolId(id: string, config: GetPoolConfig): boolean {
  if (!config.enableValidation) {
    return true
  }
  if (!id.startsWith('0x')) {
    return false
  }
  const hex = id.slice(2)
  return hex.length >= 40 && hex.length <= 64 && /^[a-fA-F0-9]+$/.test(hex)
}

function tokenAddressFromSubgraph(token: SubgraphTokenRef | null): string | null {
  if (!token?.id) {
    return null
  }
  const raw = token.id.trim().toLowerCase()
  const parts = raw.split(':')
  const last = parts[parts.length - 1] ?? raw
  return ADDR_40.test(last) ? last : ADDR_40.test(raw) ? raw : null
}

function subgraphV3ToPool(
  row: SubgraphV3PoolEntity,
  chainId: number,
  config: GetPoolConfig,
): Pool | null {
  if (!row?.token0 || !row?.token1) {
    return null
  }
  const poolId = row.id.toLowerCase()
  if (!isValidV3PoolId(poolId, config)) {
    return null
  }
  const t0 = tokenAddressFromSubgraph(row.token0)
  const t1 = tokenAddressFromSubgraph(row.token1)
  if (!t0 || !t1) {
    return null
  }

  const pool = new Pool()
  const anyPool = pool as unknown as Record<string, unknown>
  anyPool.poolId = poolId
  anyPool.token0 = t0
  anyPool.token1 = t1
  anyPool.tick = parseTick(row.tick)
  anyPool.liquidity = extractNumericValue(row.liquidity)
  anyPool.sqrtPriceX96 = extractNumericValue(row.sqrtPrice)
  anyPool.fee = convertFeeTierToFeeBips(row.feeTier)
  anyPool.tickSpacing = resolveV3TickSpacingFromFee(Number(anyPool.fee) || 0)
  anyPool.protocolVersion = PoolsProtocolVersion.V3
  anyPool.chainId = chainId
  anyPool.isDynamicFee = false
  anyPool.totalLiquidityUsd = extractNumericValue(row.totalValueLockedUSD)
  anyPool.apr = 0
  anyPool.boostedApr = 0
  anyPool.totalApr = 0
  return pool
}

function subgraphV4ToPool(
  row: SubgraphV4PoolEntity,
  chainId: number,
  config: GetPoolConfig,
): Pool | null {
  if (!row?.token0 || !row?.token1) {
    return null
  }
  const poolId = row.id.toLowerCase()
  if (!isValidV4PoolId(poolId, config)) {
    return null
  }
  const t0 = tokenAddressFromSubgraph(row.token0)
  const t1 = tokenAddressFromSubgraph(row.token1)
  if (!t0 || !t1) {
    return null
  }

  const fee = convertFeeTierToFeeBips(row.feeTier)
  const hooksAddr = row.hooks?.trim().toLowerCase() || '0x0000000000000000000000000000000000000000'
  const tickSpacingRaw = parseTickSpacing(row.tickSpacing)
  const tickSpacing =
    tickSpacingRaw > 0
      ? tickSpacingRaw
      : resolveV4TickSpacingFromPoolId({
          currency0: t0,
          currency1: t1,
          fee,
          hooks: hooksAddr,
          poolId,
        })

  const pool = new Pool()
  const anyPool = pool as unknown as Record<string, unknown>
  anyPool.poolId = poolId
  anyPool.token0 = t0
  anyPool.token1 = t1
  anyPool.tick = parseTick(row.tick)
  anyPool.liquidity = extractNumericValue(row.liquidity)
  anyPool.sqrtPriceX96 = extractNumericValue(row.sqrtPrice)
  anyPool.fee = fee
  anyPool.tickSpacing = tickSpacing
  anyPool.protocolVersion = PoolsProtocolVersion.V4
  anyPool.chainId = chainId
  anyPool.isDynamicFee = false
  anyPool.totalLiquidityUsd = extractNumericValue(row.totalValueLockedUSD)
  anyPool.apr = 0
  anyPool.boostedApr = 0
  anyPool.totalApr = 0
  if (ADDR_40.test(hooksAddr)) {
    anyPool.hooks = new Hook({ address: hooksAddr })
  }
  return pool
}

function parseBoostedAprValue(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === '') {
    return 0
  }
  const n = typeof value === 'number' ? value : parseFloat(String(value))
  return isNaN(n) || !isFinite(n) ? 0 : n
}

/**
 * 与本地 getPoolService convertLocalPoolToPool 一致：boostedApr 来自活动；totalApr = apr + boosted（有 boost 时）
 */
function boostedAprFromV4RewardsPool(row: SubgraphV4PoolRewardsEntity | null): number {
  if (!row) {
    return 0
  }
  const fromActive = parseBoostedAprValue(row.activeRewardsCampaign?.boostedApr)
  if (fromActive > 0) {
    return fromActive
  }
  const first = row.rewardsCampaigns?.[0]
  return parseBoostedAprValue(first?.boostedApr)
}

function mergeV4BoostedAprIntoPool(pool: Pool, boostedApr: number): void {
  if (boostedApr <= 0) {
    return
  }
  const anyPool = pool as unknown as Record<string, unknown>
  const apr = typeof anyPool.apr === 'number' ? anyPool.apr : parseFloat(String(anyPool.apr ?? 0))
  const baseApr = isNaN(apr) || !isFinite(apr) ? 0 : apr
  anyPool.boostedApr = boostedApr
  anyPool.totalApr = baseApr + boostedApr
}

async function runPoolQuery<T>(
  label: string,
  fn: () => Promise<T>,
  config: GetPoolConfig,
): Promise<T | null> {
  try {
    return await retryWithBackoff(fn, {
      maxAttempts: Math.max(1, config.maxRetries),
      initialDelay: config.retryDelay,
      maxDelay: config.retryDelay * 4,
    })
  } catch (error) {
    if (config.enableDetailedLogging) {
      getLogger().debug(`GetPool subgraph: ${label} exhausted or failed`, {
        error: error instanceof Error ? error.message : String(error),
      })
    }
    return null
  }
}

async function fetchV3PoolFromSubgraph(
  chainId: number,
  poolIdLower: string,
  config: GetPoolConfig,
  clientOptions?: ChainApolloClientOptions,
): Promise<Pool | null> {
  const chain = getChainFromChainId(chainId)
  if (!chain) {
    return null
  }
  if (config.filterTestnets && isTestnetChainId(chainId)) {
    return null
  }

  let validatedChain: ReturnType<typeof AddressValidator.validateChain>
  try {
    validatedChain = AddressValidator.validateChain(chain, 'chain')
  } catch {
    return null
  }

  const client = createChainApolloClient(validatedChain, ProtocolVersionEnum.V3, clientOptions)
  const result = await runPoolQuery(
    'V3 pool',
    () =>
      Promise.race([
        client
          .query<{ pool: SubgraphV3PoolEntity | null }>({
            query: GET_POOL_QUERY,
            variables: { poolId: poolIdLower },
            fetchPolicy: 'network-only',
          })
          .then((r) => r.data?.pool ?? null),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Subgraph query timeout')), config.subgraphTimeout),
        ),
      ]),
    config,
  )

  if (!result) {
    return null
  }
  return subgraphV3ToPool(result, chainId, config)
}

async function fetchV4PoolFromSubgraph(
  chainId: number,
  poolIdLower: string,
  config: GetPoolConfig,
  clientOptions?: ChainApolloClientOptions,
): Promise<Pool | null> {
  const chain = getChainFromChainId(chainId)
  if (!chain) {
    return null
  }
  if (config.filterTestnets && isTestnetChainId(chainId)) {
    return null
  }

  let validatedChain: ReturnType<typeof AddressValidator.validateChain>
  try {
    validatedChain = AddressValidator.validateChain(chain, 'chain')
  } catch {
    return null
  }

  const client = createChainApolloClient(validatedChain, ProtocolVersionEnum.V4, clientOptions)

  const poolQuery = () =>
    Promise.race([
      client
        .query<{ pool: SubgraphV4PoolEntity | null }>({
          query: GET_V4_POOL_QUERY,
          variables: { poolId: poolIdLower },
          fetchPolicy: 'network-only',
        })
        .then((r) => r.data?.pool ?? null),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Subgraph query timeout')), config.subgraphTimeout),
      ),
    ])

  const rewardsQuery = () =>
    Promise.race([
      client
        .query<{ pool: SubgraphV4PoolRewardsEntity | null }>({
          query: GET_V4_POOL_REWARDS_QUERY,
          variables: { poolId: poolIdLower },
          fetchPolicy: 'network-only',
        })
        .then((r) => r.data?.pool ?? null),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Subgraph query timeout')), config.subgraphTimeout),
      ),
    ])

  const [result, rewardsRow] = await Promise.all([
    runPoolQuery('V4 pool', poolQuery, config),
    runPoolQuery('V4 pool rewards', rewardsQuery, config),
  ])

  if (!result) {
    return null
  }
  const pool = subgraphV4ToPool(result, chainId, config)
  if (!pool) {
    return null
  }

  const boosted = boostedAprFromV4RewardsPool(rewardsRow)
  if (boosted > 0 && config.enableDetailedLogging) {
    getLogger().debug('GetPool subgraph: V4 merged boostedApr from rewards query', {
      chainId,
      poolId: poolIdLower,
      boostedApr: boosted,
    })
  }
  mergeV4BoostedAprIntoPool(pool, boosted)
  return pool
}

function isLikelyV4PoolIdHex(poolIdLower: string): boolean {
  if (!poolIdLower.startsWith('0x')) {
    return false
  }
  const hex = poolIdLower.slice(2)
  return hex.length === 64 && /^[a-f0-9]+$/.test(hex)
}

/**
 * 单池 Subgraph 回退（与 listPools 使用同一 Apollo 客户端与重试策略）。
 */
export async function fetchSinglePoolFromSubgraph(
  chainId: number,
  poolId: string,
  protocolVersion: PoolsProtocolVersion,
  config: GetPoolConfig,
  clientOptions?: ChainApolloClientOptions,
): Promise<Pool | null> {
  const poolIdLower = poolId.trim().toLowerCase()
  if (!poolIdLower) {
    return null
  }

  const pv = protocolVersion

  if (pv === PoolsProtocolVersion.V2) {
    return null
  }

  if (pv === PoolsProtocolVersion.V3) {
    return fetchV3PoolFromSubgraph(chainId, poolIdLower, config, clientOptions)
  }

  if (pv === PoolsProtocolVersion.V4) {
    return fetchV4PoolFromSubgraph(chainId, poolIdLower, config, clientOptions)
  }

  // UNSPECIFIED：先按 id 形态猜版本，再双查兜底
  if (isLikelyV4PoolIdHex(poolIdLower)) {
    const v4 = await fetchV4PoolFromSubgraph(chainId, poolIdLower, config, clientOptions)
    if (v4) {
      return v4
    }
    return fetchV3PoolFromSubgraph(chainId, poolIdLower, config, clientOptions)
  }

  const v3 = await fetchV3PoolFromSubgraph(chainId, poolIdLower, config, clientOptions)
  if (v3) {
    return v3
  }
  return fetchV4PoolFromSubgraph(chainId, poolIdLower, config, clientOptions)
}
