/**
 * PositionWeb - 根据 tokenId 从 Subgraph 获取 V3/V4 仓位 meta
 *
 * V3: position(id: tokenId) → pool.token0, pool.token1 → 构建 Data
 * V4: position(id: tokenId) → pool.token0, pool.token1 → 构建 Data
 *
 * 用于 server/routes/functions/positions/v3.ts, v4.ts 的动态 meta 注入
 */

import type { Data } from '../routes/functions/types.js'
import { buildDefaultMetaImageUrl, buildPoolImageUrl } from '../routes/functions/utils/keys.js'
import { createChainApolloClient } from '../graphql/client.js'
import { AddressValidator } from '../graphql/utils/validation.js'
import { ProtocolVersion } from '../types/graphql.js'
import {
  GET_V3_POSITION_QUERY,
  GET_V4_POSITION_META_QUERY,
} from '../graphql/queries/poolQueries.js'
import type { Chain } from '../types/chain.js'
import { getLogger } from './logger.js'

interface PoolMeta {
  id: string
  feeTier?: number | string
  token0?: { id: string; symbol?: string; name?: string }
  token1?: { id: string; symbol?: string; name?: string }
}

function poolToData(
  pool: PoolMeta,
  networkName: string,
  requestUrl: string,
  protocolVersion: ProtocolVersion
): Data | null {
  if (!pool?.token0 || !pool?.token1) {return null}
  const token0 = pool.token0
  const token1 = pool.token1
  const feeTierNum = typeof pool.feeTier === 'number' ? pool.feeTier : parseFloat(String(pool.feeTier || 3000))
  const feeTier = `${(feeTierNum || 3000) / 10_000}%`
  const origin = new URL(requestUrl).origin
  // V3 pool.id 为池地址；V4 pool.id 可能为 poolId，图片回退用默认
  const usePoolImage = /^0x[a-fA-F0-9]{40}$/.test(pool.id)
  const image = usePoolImage
    ? buildPoolImageUrl(origin, networkName, pool.id)
    : buildDefaultMetaImageUrl(origin)
  const name = `${token0.symbol ?? 'Token0'}/${token1.symbol ?? 'Token1'}`
  const title = `${name} on Uniswap`
  return {
    title,
    image,
    url: requestUrl,
    name,
    poolData: {
      token0Symbol: token0.symbol,
      token1Symbol: token1.symbol,
      feeTier,
      protocolVersion,
    },
  }
}

/**
 * 从 V3 Subgraph 根据 tokenId 获取仓位 meta
 */
export async function queryV3PositionMeta(
  chainName: string,
  tokenId: string,
  requestUrl: string
): Promise<Data | undefined> {
  try {
    const chain = AddressValidator.validateChain(chainName as Chain, 'chain')
    const tokenIdStr = String(BigInt(tokenId))
    const client = createChainApolloClient(chain, ProtocolVersion.V3)
    const result = await client.query<{ position?: { pool?: PoolMeta } }>({
      query: GET_V3_POSITION_QUERY,
      variables: { tokenId: tokenIdStr },
      fetchPolicy: 'network-only',
    })
    const pool = result?.data?.position?.pool
    if (!pool) {return undefined}
    const data = poolToData(pool, chainName, requestUrl, ProtocolVersion.V3)
    return data ?? undefined
  } catch (e) {
    getLogger().warn('[positionWeb] V3 position meta failed', {
      chainName,
      tokenId,
      error: e instanceof Error ? e.message : String(e),
    })
    return undefined
  }
}

/**
 * 从 V4 Subgraph 根据 tokenId 获取仓位 meta
 */
export async function queryV4PositionMeta(
  chainName: string,
  tokenId: string,
  requestUrl: string
): Promise<Data | undefined> {
  try {
    const chain = AddressValidator.validateChain(chainName as Chain, 'chain')
    const tokenIdStr = String(BigInt(tokenId))
    const client = createChainApolloClient(chain, ProtocolVersion.V4)
    const result = await client.query<{ position?: { pool?: PoolMeta } }>({
      query: GET_V4_POSITION_META_QUERY,
      variables: { tokenId: tokenIdStr },
      fetchPolicy: 'network-only',
    })
    const pool = result?.data?.position?.pool
    if (!pool) {return undefined}
    const data = poolToData(pool, chainName, requestUrl, ProtocolVersion.V4)
    return data ?? undefined
  } catch (e) {
    getLogger().warn('[positionWeb] V4 position meta failed', {
      chainName,
      tokenId,
      error: e instanceof Error ? e.message : String(e),
    })
    return undefined
  }
}
