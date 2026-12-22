/**
 * Token/Pool meta（OG、分享图）数据：单一数据源路径。
 * 顺序：meta 缓存 → localDataService（tokenDataForMeta / poolDataForMeta）→ 进程内 graphql.execute（与 QueryResolver 一致，无 HTTP 自调用）。
 *
 * 缓存策略：读写在 metaWebDataCache（内存 + Redis，TTL = CACHE_TTL.META_TOKEN / META_POOL，与前端 Worker max-age 对齐）；本文件不写 TTL。
 * 未命中且解析失败时不写入缓存（避免长期缓存「无数据」）。
 */

import { execute, type DocumentNode, type ExecutionResult } from 'graphql'
import type { Data } from '../../routes/functions/types.js'
import { exploreUrlParamToGraphqlChain } from '../../routes/functions/utils/exploreUrlParamToGraphqlChain.js'
import {
  isInvalidPoolMetaRequest,
  isInvalidTokenMetaRequest,
} from '../../routes/functions/utils/metaRequestValidation.js'
import type { Chain } from '../../types/chain.js'
import type { ProtocolVersion } from '../../types/graphql.js'
import { getLogger } from '../../utils/logger.js'
import { resolveClientLogoUrl } from '../../utils/logoUrl.js'
import {
  META_WEB_TOKEN_QUERY,
  META_WEB_V2_PAIR_QUERY,
  META_WEB_V3_POOL_QUERY,
} from '../queries/metaWebQueries.js'
import { buildInternalGraphQLContext, getGraphQLSchema } from '../server.js'
import { getLocalDataSourceApi } from './localDataService.js'
import {
  getCachedPoolMeta,
  getCachedTokenMeta,
  setCachedPoolMeta,
  setCachedTokenMeta,
} from './metaWebDataCache.js'

const NATIVE_CHAIN_ID = 'NATIVE'

const META_WEB_GRAPHQL_TIMEOUT_MS = (() => {
  const n = Number.parseInt(process.env.META_WEB_GRAPHQL_TIMEOUT_MS ?? '5000', 10)
  return Number.isFinite(n) && n > 0 ? n : 5000
})()

/** 与 schema TokenProject 及前端 TokenWeb `project.logo.url` 对齐；保留 logoUrl 作回退。 */
type TokenProjectShape =
  | {
      logo?: { url?: string | null } | null
      logoUrl?: string | null
    }
  | null
  | undefined

type TokenGqlShape = {
  id?: string
  symbol?: string | null
  name?: string | null
  project?: TokenProjectShape
}

function resolveProjectLogoUrl(project: TokenProjectShape): string | undefined {
  if (!project) {
    return undefined
  }
  const fromLogo = resolveClientLogoUrl(project.logo?.url)
  if (fromLogo) {
    return fromLogo
  }
  return resolveClientLogoUrl(project.logoUrl) ?? undefined
}

type PoolGqlShape = {
  token0?: TokenGqlShape | null
  token1?: TokenGqlShape | null
  feeTier?: number | null
  protocolVersion?: string | null
}

function tokenPreviewImageUrl(origin: string, networkName: string, tokenAddress: string): string {
  return `${origin}/api/image/tokens/${networkName}/${tokenAddress}`
}

function poolPreviewImageUrl(origin: string, networkName: string, poolAddress: string): string {
  return `${origin}/api/image/pools/${networkName}/${poolAddress}`
}

function convertTokenAddress(networkName: string, tokenAddress: string): string | undefined {
  if (tokenAddress !== NATIVE_CHAIN_ID) {
    return tokenAddress || undefined
  }
  switch (networkName) {
    case 'CELO':
      return '0x471EcE3750Da237f93B8E339c536989b8978a438'
    case 'POLYGON':
      return '0x0000000000000000000000000000000000001010'
    default:
      return undefined
  }
}

async function runGraphql(
  document: DocumentNode,
  variableValues: Record<string, unknown>,
  chain: Chain,
  requestOrigin?: string,
): Promise<ExecutionResult> {
  const schema = getGraphQLSchema()
  const contextValue = await buildInternalGraphQLContext({ chain, requestOrigin })
  const exec = execute({
    schema,
    document,
    contextValue,
    variableValues,
    rootValue: {},
  })
  const timeout = new Promise<never>((_, reject) => {
    setTimeout(() => reject(new Error('MetaWeb GraphQL timeout')), META_WEB_GRAPHQL_TIMEOUT_MS)
  })
  try {
    return await Promise.race([exec, timeout])
  } catch (e) {
    getLogger().debug('metaWebDataService: graphql execute timeout or error', {
      error: e instanceof Error ? e.message : String(e),
    })
    return { data: null }
  }
}

/**
 * 与 apps/web/functions 的 TokenWeb 行为一致：返回 Data 或 undefined。
 */
export async function queryTokenWebForMeta(
  networkName: string,
  tokenAddress: string,
  url: string,
): Promise<Data | undefined> {
  if (isInvalidTokenMetaRequest(networkName, tokenAddress)) {
    return undefined
  }
  const gqlChain = exploreUrlParamToGraphqlChain(networkName)
  if (!gqlChain) {
    return undefined
  }
  try {
    const origin = new URL(url).origin
    const cached = await getCachedTokenMeta(origin, networkName, tokenAddress)
    if (cached) {
      return {
        ...cached,
        url,
        image: tokenPreviewImageUrl(origin, networkName, tokenAddress),
      }
    }

    const convertedAddress = convertTokenAddress(gqlChain, tokenAddress)
    const addressForLocal =
      convertedAddress ?? (tokenAddress === NATIVE_CHAIN_ID ? undefined : tokenAddress)
    const localTokenData = getLocalDataSourceApi().tokenDataForMeta(gqlChain, addressForLocal)
    if (localTokenData) {
      const symbol = localTokenData.symbol ?? 'UNK'
      const formattedAsset: Data = {
        title: symbol ? 'Get ' + symbol + ' on Uniswap' : 'View Token on Uniswap',
        image: tokenPreviewImageUrl(origin, networkName, tokenAddress),
        url,
        tokenData: { symbol },
        name: symbol === 'UNK' ? 'Token' : symbol,
      }
      setCachedTokenMeta(origin, networkName, tokenAddress, formattedAsset)
      return formattedAsset
    }

    const image = tokenPreviewImageUrl(origin, networkName, tokenAddress)
    const result = await runGraphql(
      META_WEB_TOKEN_QUERY,
      {
        chain: gqlChain,
        address: convertedAddress ?? null,
      },
      gqlChain,
      origin,
    )

    if (result.errors?.length) {
      getLogger().debug('metaWebDataService: token graphql errors', {
        errors: result.errors.map((e) => e.message).join('; '),
      })
    }

    const asset = result.data?.token as TokenGqlShape | null | undefined
    if (!asset) {
      return undefined
    }
    if (!asset.symbol && !asset.name) {
      return undefined
    }

    const tokenImage = resolveProjectLogoUrl(asset.project)
    const title = asset.symbol
      ? 'Get ' + asset.symbol + ' on Uniswap'
      : asset.name
      ? 'Get ' + asset.name + ' on Uniswap'
      : 'View Token on Uniswap'

    const formattedAsset: Data = {
      title,
      image,
      url,
      tokenData: {
        symbol: asset.symbol ?? 'UNK',
      },
      ogImage: tokenImage ?? undefined,
      name: asset.name ?? 'Token',
    }

    setCachedTokenMeta(origin, networkName, tokenAddress, formattedAsset)
    return formattedAsset
  } catch (error) {
    getLogger().warn('metaWebDataService: queryTokenWebForMeta failed', {
      error: error instanceof Error ? error.message : String(error),
    })
    return undefined
  }
}

/**
 * 与 apps/web/functions 的 PoolWeb 行为一致：先 V3 再 V2。
 */
export async function queryPoolWebForMeta(
  networkName: string,
  poolAddress: string,
  url: string,
): Promise<Data | undefined> {
  if (isInvalidPoolMetaRequest(networkName, poolAddress)) {
    return undefined
  }
  const gqlChain = exploreUrlParamToGraphqlChain(networkName)
  if (!gqlChain) {
    return undefined
  }
  try {
    const origin = new URL(url).origin
    const cached = await getCachedPoolMeta(origin, networkName, poolAddress)
    if (cached) {
      return {
        ...cached,
        url,
        image: poolPreviewImageUrl(origin, networkName, poolAddress),
      }
    }

    const localPoolData = getLocalDataSourceApi().poolDataForMeta(gqlChain, poolAddress)
    if (localPoolData) {
      const name =
        [localPoolData.token0Symbol, localPoolData.token1Symbol].filter(Boolean).join('/') || 'Pool'
      const formattedAsset: Data = {
        title: `${name} on Uniswap`,
        image: poolPreviewImageUrl(origin, networkName, poolAddress),
        url,
        name,
        poolData: localPoolData,
      }
      setCachedPoolMeta(origin, networkName, poolAddress, formattedAsset)
      return formattedAsset
    }

    const image = poolPreviewImageUrl(origin, networkName, poolAddress)

    let v3Data: PoolGqlShape | null = null
    const v3Result = await runGraphql(
      META_WEB_V3_POOL_QUERY,
      { chain: gqlChain, address: poolAddress },
      gqlChain,
      origin,
    )
    if (!v3Result.errors?.length) {
      v3Data = (v3Result.data?.v3Pool as PoolGqlShape | null | undefined) ?? null
    }

    let v2Data: PoolGqlShape | null = null
    if (!v3Data) {
      const v2Result = await runGraphql(
        META_WEB_V2_PAIR_QUERY,
        { chain: gqlChain, address: poolAddress },
        gqlChain,
        origin,
      )
      if (!v2Result.errors?.length) {
        v2Data = (v2Result.data?.v2Pair as PoolGqlShape | null | undefined) ?? null
      }
    }

    const data = v3Data ?? v2Data
    if (!data) {
      return undefined
    }

    const token0 = data.token0
    const token1 = data.token1
    if (!token0?.symbol && !token1?.symbol) {
      return undefined
    }

    const token0Image = resolveProjectLogoUrl(token0?.project)
    const token1Image = resolveProjectLogoUrl(token1?.project)
    const feeTier = v3Data ? `${Number(v3Data.feeTier ?? 3000) / 10_000}%` : '0.3%'
    const protocolVersion: ProtocolVersion = (data.protocolVersion ?? 'V3') as ProtocolVersion
    const name = `${token0?.symbol}/${token1?.symbol}`
    const title = `${name} on Uniswap`

    const formattedAsset: Data = {
      title,
      image,
      url,
      name,
      poolData: {
        token0Symbol: token0?.symbol ?? undefined,
        token1Symbol: token1?.symbol ?? undefined,
        feeTier,
        protocolVersion,
        token0Image,
        token1Image,
      },
    }

    setCachedPoolMeta(origin, networkName, poolAddress, formattedAsset)
    return formattedAsset
  } catch (error) {
    getLogger().warn('metaWebDataService: queryPoolWebForMeta failed', {
      error: error instanceof Error ? error.message : String(error),
    })
    return undefined
  }
}
