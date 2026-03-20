/**
 * PoolWeb 服务 - 对应前端 V3PoolDocument/V3PoolQuery、V2PairDocument/V2PairQuery
 *
 * 调用 GraphQL v3Pool(chain, address) 和 v2Pair(chain, address) 查询，
 * 先查 V3，再查 V2，优先使用 V3 结果。返回 Pool 元数据（用于 meta 页、分享图等）。
 * 与 packages/uniswap/.../web/pool.graphql 中的 V3Pool / V2Pair query 一致。
 */

import axios from 'axios'
import type { Data } from '../routes/functions/types.js'
import { buildPoolImageUrl } from '../routes/functions/utils/keys.js'
import type { ProtocolVersion } from '../types/graphql.js'
import { getCachedPoolMeta, setCachedPoolMeta } from './metaDataCache.js'
import { getLocalDataSourceApi } from '../graphql/services/localDataService.js'
import type { Chain } from '../types/chain.js'

// 优先使用配置的 GraphQL；未配置时后端自调用（开发/生产统一）
const GRAPHQL_ENDPOINT =
  process.env.REACT_APP_UNISWAP_BASE_API_URL ||
  (process.env.PORT ? `http://localhost:${process.env.PORT}/v1/graphql` : null) ||
  'https://interface.gateway.uniswap.org/v1/graphql';

// 多级 API Key 配置 - 按优先级排序
const getApiKey = () => {
  if (process.env.UNISWAP_API_KEY) return process.env.UNISWAP_API_KEY;
  if (process.env.UNISWAP_API_KEY_BACKUP) return process.env.UNISWAP_API_KEY_BACKUP;
  if (process.env.NODE_ENV === 'development') return process.env.UNISWAP_API_KEY_PUBLIC || 'demo-key';
  return null;
};

/**
 * V3Pool query 对应的 GraphQL 文档（与 pool.graphql V3Pool 一致，meta 用子集）
 */
const V3_POOL_QUERY = `
  query V3Pool($chain: Chain!, $address: String!) {
    v3Pool(chain: $chain, address: $address) {
      id
      token0 {
        id
        symbol
        name
        project {
          logoUrl
        }
      }
      token1 {
        id
        symbol
        name
        project {
          logoUrl
        }
      }
      feeTier
      protocolVersion
    }
  }
`;

/**
 * V2Pair query 对应的 GraphQL 文档（与 pool.graphql V2Pair 一致，meta 用子集）
 */
const V2_PAIR_QUERY = `
  query V2Pair($chain: Chain!, $address: String!) {
    v2Pair(chain: $chain, address: $address) {
      id
      token0 {
        id
        symbol
        name
        project {
          logoUrl
        }
      }
      token1 {
        id
        symbol
        name
        project {
          logoUrl
        }
      }
      protocolVersion
    }
  }
`;

async function getImageWithFallback(imageUrl: string | undefined, fallbackPath: string): Promise<string | undefined> {
  if (!imageUrl) return undefined;
  try {
    return imageUrl;
  } catch {
    try {
      const githubUrl = `https://raw.githubusercontent.com/Uniswap/interface/main/public/img/token/${fallbackPath}`;
      return githubUrl;
    } catch {
      return undefined;
    }
  }
}

/**
 * 执行 V3Pool + V2Pair 查询，返回 Pool 元数据（Data 格式）
 * 查询顺序：先 V3Pool，再 V2Pair；优先使用 V3 结果
 */
export async function queryPoolWeb(networkName: string, poolAddress: string, url: string): Promise<Data | undefined> {
  try {
    const uppercaseNetworkName = networkName.toUpperCase()
    const cached = getCachedPoolMeta(uppercaseNetworkName, poolAddress)
    if (cached) {
      const origin = new URL(url).origin
      return {
        ...cached,
        url,
        image: buildPoolImageUrl(origin, networkName, poolAddress),
      }
    }

    // 优先使用本地数据，避免 GraphQL 冷读
    const localPoolData = getLocalDataSourceApi().poolDataForMeta(uppercaseNetworkName as Chain, poolAddress)
    if (localPoolData) {
      const origin = new URL(url).origin
      const name = [localPoolData.token0Symbol, localPoolData.token1Symbol].filter(Boolean).join('/') || 'Pool'
      const formattedAsset: Data = {
        title: `${name} on Uniswap`,
        image: buildPoolImageUrl(origin, networkName, poolAddress),
        url,
        name,
        poolData: localPoolData,
      }
      setCachedPoolMeta(uppercaseNetworkName, poolAddress, formattedAsset)
      return formattedAsset
    }

    const origin = new URL(url).origin
    const image = buildPoolImageUrl(origin, networkName, poolAddress)
    const apiKey = getApiKey()
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.5735.110 Safari/537.36',
    }
    if (apiKey) headers['x-api-key'] = apiKey

    // 先查 V3 Pool（对应 V3PoolDocument / V3PoolQuery）
    let v3Data: { token0?: { id?: string; symbol?: string; name?: string; project?: { logoUrl?: string } }; token1?: { id?: string; symbol?: string; name?: string; project?: { logoUrl?: string } }; feeTier?: number; protocolVersion?: string } | null = null
    try {
      const v3Response = await axios.post(
        GRAPHQL_ENDPOINT,
        { query: V3_POOL_QUERY, variables: { chain: uppercaseNetworkName, address: poolAddress } },
        { headers, timeout: 5000 }
      )
      v3Data = v3Response.data?.data?.v3Pool ?? null
    } catch {
      // V3 查不到时继续查 V2（errorPolicy: 'all' 等价逻辑）
    }

    // 若 V3 无数据，再查 V2 Pair（对应 V2PairDocument / V2PairQuery）
    let v2Data: { token0?: { id?: string; symbol?: string; name?: string; project?: { logoUrl?: string } }; token1?: { id?: string; symbol?: string; name?: string; project?: { logoUrl?: string } }; protocolVersion?: string } | null = null
    if (!v3Data) {
      try {
        const v2Response = await axios.post(
          GRAPHQL_ENDPOINT,
          { query: V2_PAIR_QUERY, variables: { chain: uppercaseNetworkName, address: poolAddress } },
          { headers, timeout: 5000 }
        )
        v2Data = v2Response.data?.data?.v2Pair ?? null
      } catch {
        // V2 也失败
      }
    }

    const data = v3Data ?? v2Data
    if (!data) return undefined

    const token0 = data.token0
    const token1 = data.token1
    // 仅当有真实 token 信息（至少一个 symbol）时才返回 meta，与 tokenWeb 策略一致
    if (!token0?.symbol && !token1?.symbol) return undefined
    const token0Image = await getImageWithFallback(
      token0?.project?.logoUrl,
      `tokens/${uppercaseNetworkName}/${token0?.id}.png`
    )
    const token1Image = await getImageWithFallback(
      token1?.project?.logoUrl,
      `tokens/${uppercaseNetworkName}/${token1?.id}.png`
    )

    const feeTier = v3Data ? `${(v3Data.feeTier ?? 3000) / 10_000}%` : '0.3%'
    const protocolVersion: ProtocolVersion = (data.protocolVersion ?? 'V3') as ProtocolVersion
    const name = `${token0?.symbol}/${token1?.symbol}`
    const title = `${name} on Uniswap`

    const formattedAsset: Data = {
      title,
      image,
      url,
      name,
      poolData: {
        token0Symbol: token0?.symbol,
        token1Symbol: token1?.symbol,
        feeTier,
        protocolVersion,
        token0Image,
        token1Image,
      },
    }

    setCachedPoolMeta(uppercaseNetworkName, poolAddress, formattedAsset)
    return formattedAsset
  } catch (error) {
    console.error('Error fetching pool data:', error)
    return undefined
  }
}

/** @deprecated 使用 queryPoolWeb，保留以兼容旧引用 */
export const getPool = queryPoolWeb
