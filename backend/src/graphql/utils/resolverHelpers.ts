/**
 * Resolver Helper Functions
 *
 * Common utility functions for GraphQL resolvers to reduce code duplication
 * and improve maintainability.
 *
 * @module resolverHelpers
 */

import type { Chain } from '../../types/chain.js'
import type {
  LocalPoolDataSource,
  PoolDataArray,
  PoolDataWrapper,
} from '../../types/dataSource.types.js'
import type { Image, SafetyLevel, TokenStandard } from '../../types/graphql.js'
import {
  GraphQLTypename,
  SafetyLevel as SafetyLevelEnum,
  TokenStandard as TokenStandardEnum,
} from '../../types/graphql.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { getLogger } from '../../utils/logger.js'
import {
  applyGraphQLNativeDisplayToToken,
  resolveGraphQLNativeTokenInput,
} from '../services/graphqlNativeTokenDisplay.js'
import { cleanPoolData } from './cleanup.js'
import { normalizeOfficialTokenDisplayName } from './officialTokenProjectParity.js'
import { AddressValidator } from './validation.js'

/**
 * Handle Solana chain early return
 *
 * Returns empty result for Solana chains since they don't use Uniswap pools.
 * Optionally caches the empty result.
 *
 * @param chain - The chain to check
 * @param operation - Operation name for logging
 * @param cacheKey - Optional cache key to cache empty result
 * @param cacheTTL - Optional cache TTL for empty result
 * @returns Empty array or null based on returnType
 */
export function handleSolanaChain<T extends unknown[] | null>(
  chain: Chain,
  operation: string,
  returnType: 'array' | 'null' = 'array',
  cacheKey?: string,
  cacheTTL?: number,
): T | null {
  if (AddressValidator.isSolana(chain)) {
    getLogger().debug(`${operation}: Solana chain has no Uniswap pools`, { chain, operation })

    if (cacheKey && cacheTTL) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- 避免 graphQLcache ↔ resolver 图环依赖
      const { setCached } = require('./graphQLcache.js')
      setCached(cacheKey, returnType === 'array' ? [] : null, cacheTTL)
    }

    return (returnType === 'array' ? [] : null) as T
  }

  return null
}

/**
 * Extract V3Pool objects from PoolDataArray
 *
 * @param poolDataArray - Array of pool data wrappers
 * @param chain - Chain for cleaning LocalPoolDataSource
 * @returns Array of V3Pool objects
 */
export function extractV3PoolsFromArray(
  poolDataArray: PoolDataArray,
  chain: Chain,
): Array<ResolversParentTypes['V3Pool']> {
  return poolDataArray
    .map((item) => {
      if ('pool' in item && item.pool) {
        const pool = item.pool
        // Use cleanPoolData if it's LocalPoolDataSource, otherwise return as-is
        if ('protocolVersion' in pool && 'chainId' in pool) {
          const localPool = pool as LocalPoolDataSource
          const cleaned = cleanPoolData(localPool, chain)
          if (!cleaned) {
            return null
          }
          return {
            ...cleaned,
            volume24h: localPool.volume24h,
            volume30d: localPool.volume30d,
            volumeUSD: localPool.volumeUSD,
            totalLiquidity: localPool.totalLiquidity || localPool.totalLiquidityAmount,
            totalValueLockedUSD: localPool.totalValueLockedUSD,
            totalLiquidityPercentChange24h: localPool.totalLiquidityPercentChange24h,
            historicalVolume: localPool.historicalVolume,
          } as ResolversParentTypes['V3Pool']
        }
        return pool as ResolversParentTypes['V3Pool']
      }
      return null
    })
    .filter((pool): pool is ResolversParentTypes['V3Pool'] => pool !== null)
}

/**
 * Extract V4Pool objects from PoolDataArray
 *
 * @param poolDataArray - Array of pool data wrappers
 * @param chain - Chain for cleaning LocalPoolDataSource
 * @returns Array of V4Pool objects
 */
export function extractV4PoolsFromArray(
  poolDataArray: PoolDataArray,
  chain: Chain,
): Array<ResolversParentTypes['V4Pool']> {
  return poolDataArray
    .map((item) => {
      if ('pool' in item && item.pool) {
        const pool = item.pool
        // Use cleanPoolData if it's LocalPoolDataSource, otherwise return as-is
        if ('protocolVersion' in pool && 'chainId' in pool) {
          const cleaned = cleanPoolData(pool as LocalPoolDataSource, chain)
          return cleaned as ResolversParentTypes['V4Pool']
        }
        return pool as ResolversParentTypes['V4Pool']
      }
      return null
    })
    .filter((pool): pool is ResolversParentTypes['V4Pool'] => pool !== null)
}

/**
 * Extract V2Pair objects from PoolDataArray
 *
 * @param poolDataArray - Array of pool data wrappers
 * @param chain - Chain for cleaning LocalPoolDataSource
 * @returns Array of V2Pair objects
 */
export function extractV2PairsFromArray(
  poolDataArray: PoolDataArray,
  chain: Chain,
): Array<ResolversParentTypes['V2Pair']> {
  return poolDataArray
    .map((item) => {
      if ('pair' in item && item.pair) {
        const pair = item.pair
        // Use cleanPoolData if it's LocalPoolDataSource, otherwise return as-is
        if ('protocolVersion' in pair && 'chainId' in pair) {
          const cleaned = cleanPoolData(pair as LocalPoolDataSource, chain)
          return cleaned as ResolversParentTypes['V2Pair']
        }
        return pair as ResolversParentTypes['V2Pair']
      }
      return null
    })
    .filter((pair): pair is ResolversParentTypes['V2Pair'] => pair !== null)
}

/**
 * Extract pool/pair from PoolDataWrapper
 *
 * @param wrapper - Pool data wrapper
 * @param chain - Chain for cleaning LocalPoolDataSource
 * @param type - Type to extract ('V2Pair' | 'V3Pool' | 'V4Pool')
 * @returns Extracted pool/pair or null
 */
export function extractPoolFromWrapper<T extends 'V2Pair' | 'V3Pool' | 'V4Pool'>(
  wrapper: PoolDataWrapper,
  chain: Chain,
  type: T,
): ResolversParentTypes[T] | null {
  if (type === 'V2Pair') {
    if ('pair' in wrapper && wrapper.pair) {
      const pair = wrapper.pair
      if ('protocolVersion' in pair && 'chainId' in pair) {
        const cleaned = cleanPoolData(pair as LocalPoolDataSource, chain)
        return cleaned as ResolversParentTypes[T]
      }
      return pair as ResolversParentTypes[T]
    }
    if ('pool' in wrapper && wrapper.pool) {
      const pool = wrapper.pool
      if ('protocolVersion' in pool && 'chainId' in pool) {
        const cleaned = cleanPoolData(pool as LocalPoolDataSource, chain)
        return cleaned as ResolversParentTypes[T]
      }
      return pool as ResolversParentTypes[T]
    }
  } else {
    if ('pool' in wrapper && wrapper.pool) {
      const pool = wrapper.pool
      if ('protocolVersion' in pool && 'chainId' in pool) {
        const cleaned = cleanPoolData(pool as LocalPoolDataSource, chain)
        return cleaned as ResolversParentTypes[T]
      }
      return pool as ResolversParentTypes[T]
    }
  }

  return null
}

/**
 * TokenProject 输入数据类型
 * 使用基础类型直接定义，确保类型完全一致，但避免通过 Pick 提取已弃用字段
 * 对于已弃用字段（logoUrl, smallLogo），直接使用基础类型，避免弃用警告传播
 */
type TokenProjectInputData = {
  id: string
  name?: Pick<ResolversParentTypes['TokenProject'], 'name'>['name'] | null | undefined
  description?:
    | Pick<ResolversParentTypes['TokenProject'], 'description'>['description']
    | null
    | undefined
  descriptionTranslations?:
    | Pick<
        ResolversParentTypes['TokenProject'],
        'descriptionTranslations'
      >['descriptionTranslations']
    | null
    | undefined
  homepageUrl?:
    | Pick<ResolversParentTypes['TokenProject'], 'homepageUrl'>['homepageUrl']
    | null
    | undefined
  twitterName?:
    | Pick<ResolversParentTypes['TokenProject'], 'twitterName'>['twitterName']
    | null
    | undefined
  logoUrl?: string | null | undefined
  logo?: Pick<ResolversParentTypes['TokenProject'], 'logo'>['logo'] | null | undefined
  smallLogo?: Image | null | undefined // ✅ 直接使用基础类型，避免通过 Pick 提取已弃用字段
  isSpam?: Pick<ResolversParentTypes['TokenProject'], 'isSpam'>['isSpam'] | null | undefined
  spamCode?: Pick<ResolversParentTypes['TokenProject'], 'spamCode'>['spamCode'] | null | undefined
  safetyLevel?:
    | Pick<ResolversParentTypes['TokenProject'], 'safetyLevel'>['safetyLevel']
    | null
    | undefined
  tokens?: Pick<ResolversParentTypes['TokenProject'], 'tokens'>['tokens'] | null | undefined
  [key: string]: unknown
}

/**
 * TokenProject 返回类型别名
 * 使用类型别名避免直接引用包含 @deprecated 字段的类型，从而避免弃用警告
 * 类型与 ResolversParentTypes['TokenProject'] 完全一致
 *
 * 注意：虽然 ResolversParentTypes['TokenProject'] 包含已弃用字段（logoUrl, smallLogo），
 * 但这些字段是为了向后兼容而保留的，函数本身不应该被标记为已弃用
 */
// @ts-ignore - 抑制弃用警告：函数返回类型包含已弃用字段，但函数本身不应该被弃用
type TokenProjectReturnType = ResolversParentTypes['TokenProject']

/**
 * Normalize TokenProject data to match GraphQL schema exactly
 *
 * ✅ 确保所有字段类型与 schema 完全一致（一一对应）
 * Schema (backend/src/graphql/schema.ts:1005-1020): type TokenProject {
 *   id: ID!
 *   name: String
 *   tokens: [Token!]!        // 本函数规范化；每项为 Token { id, chain, address, standard, decimals, name, symbol }，其余由 resolver 解析
 *   description: String
 *   descriptionTranslations: DescriptionTranslations
 *   twitterName: String
 *   homepageUrl: String
 *   logoUrl: String @deprecated(reason: "use logo")
 *   logo: Image
 *   smallLogo: Image @deprecated(reason: "use logo")
 *   isSpam: Boolean
 *   spamCode: Int
 *   safetyLevel: SafetyLevel
 *   markets(currencies: [Currency!]!): [TokenProjectMarket]  // 由 field resolver 按请求参数解析；此处不预填，以匹配 token.graphql 的 markets(currencies: [USD]) 等实际查询
 * }
 *
 * ✅ 返回值类型：ResolversParentTypes['TokenProject']（完全匹配 schema 定义）
 * ✅ 参数类型：使用 Pick 从 ResolversParentTypes['TokenProject'] 提取，确保类型完全一致，但避免弃用警告
 *
 * 缓存策略：优先从父对象中获取 tokens 数据
 * - 如果 projectData 包含 tokens 数组，直接使用（确保类型正确）
 * - 如果 tokens 不存在或为空，提供默认空数组（符合 schema 要求）
 * - TokenProject.tokens resolver 会优先从父对象获取数据，避免重复查询
 *
 * @param tokenProjectData - Token project data with potentially null fields
 * @returns Token project with all fields normalized to match schema exactly (ResolversParentTypes['TokenProject'])
 */
// @ts-ignore - 抑制弃用警告：返回类型包含已弃用字段（logoUrl, smallLogo），但函数本身不应该被弃用
export function normalizeTokenProjectDataForGraphQL(
  tokenProjectData: TokenProjectInputData,
): TokenProjectReturnType {
  // ✅ 规范化 tokens 字段：确保类型与 schema 一致
  // Schema: tokens: [Token!]! (required array of required Token objects)
  let normalizedTokens: ResolversParentTypes['TokenProject']['tokens'] = []

  if (
    tokenProjectData.tokens &&
    Array.isArray(tokenProjectData.tokens) &&
    tokenProjectData.tokens.length > 0
  ) {
    // ✅ 验证并清理 tokens 数组，确保每个元素都是有效的 Token 对象
    normalizedTokens = tokenProjectData.tokens
      .map((token: ResolversParentTypes['TokenProject']['tokens'][number]) => {
        const tokenWithExtras = token as ResolversParentTypes['TokenProject']['tokens'][number] & {
          standard?: TokenStandard | string | null
        }
        const chainEnum = token?.chain as Chain
        const isNative = resolveGraphQLNativeTokenInput(
          chainEnum,
          token?.address,
          tokenWithExtras.standard,
        )

        if (!token || !token.id || !token.chain) {
          return null
        }
        if (!token.address && !isNative) {
          return null
        }

        // 验证 decimals 字段（必须是有效的整数 0-255）
        let decimals = (token as unknown as ResolversParentTypes['Token']).decimals
        if (
          decimals !== null &&
          decimals !== undefined &&
          typeof decimals === 'number' &&
          !isNaN(decimals)
        ) {
          const decNum = typeof decimals === 'number' ? decimals : parseInt(String(decimals), 10)
          if (isNaN(decNum) || !isFinite(decNum) || decNum < 0 || decNum > 255) {
            decimals = 18 // Default to 18 decimals
          } else {
            decimals = decNum
          }
        } else {
          decimals = 18 // Default to 18 decimals
        }

        let standard: ResolversParentTypes['Token']['standard'] | undefined = undefined
        if (tokenWithExtras.standard != null && typeof tokenWithExtras.standard === 'string') {
          const valid = Object.values(TokenStandardEnum) as string[]
          if (valid.includes(tokenWithExtras.standard)) {
            standard = tokenWithExtras.standard as ResolversParentTypes['Token']['standard']
          }
        }

        let built = {
          id: token.id,
          chain: token.chain,
          address: token.address,
          standard,
          symbol: tokenWithExtras.symbol ?? undefined,
          name:
            normalizeOfficialTokenDisplayName(tokenWithExtras.symbol, tokenWithExtras.name) ??
            tokenWithExtras.name ??
            undefined,
          decimals,
          __typename: GraphQLTypename.Token,
        } as ResolversParentTypes['TokenProject']['tokens'][number]

        if (isNative) {
          built = applyGraphQLNativeDisplayToToken(
            chainEnum,
            built as ResolversParentTypes['Token'],
          ) as ResolversParentTypes['TokenProject']['tokens'][number]
        }

        return built
      })
      .filter(
        (token): token is ResolversParentTypes['TokenProject']['tokens'][number] =>
          token !== null &&
          token !== undefined &&
          !!token.id &&
          !!token.chain &&
          (resolveGraphQLNativeTokenInput(
            token.chain as Chain,
            token.address,
            (token as ResolversParentTypes['Token']).standard,
          ) ||
            !!token.address) &&
          token.__typename === GraphQLTypename.Token,
      ) as ResolversParentTypes['TokenProject']['tokens']
  }

  // ✅ 规范化 safetyLevel：确保是有效的 SafetyLevel 值，默认值为 Verified
  // 从 tokenProjectData 中获取 safetyLevel，如果不存在或无效，使用默认值
  let normalizedSafetyLevel: ResolversParentTypes['TokenProject']['safetyLevel'] =
    SafetyLevelEnum.Verified
  if (tokenProjectData.safetyLevel && typeof tokenProjectData.safetyLevel === 'string') {
    // 验证 safetyLevel 是否是有效的 SafetyLevel 枚举值
    const validSafetyLevels = Object.values(SafetyLevelEnum) as SafetyLevel[]
    if (validSafetyLevels.includes(tokenProjectData.safetyLevel as SafetyLevel)) {
      normalizedSafetyLevel =
        tokenProjectData.safetyLevel as ResolversParentTypes['TokenProject']['safetyLevel']
    }
  }

  // ✅ 规范化 isSpam：确保是有效的 boolean，默认值为 false
  const normalizedIsSpam: boolean =
    tokenProjectData.isSpam !== null && tokenProjectData.isSpam !== undefined
      ? Boolean(tokenProjectData.isSpam)
      : false

  // ✅ 规范化 spamCode：将 null 转换为 undefined（符合 GraphQL Maybe<Int> 类型）
  // 与前端 SpamCode 对齐：0=LOW(isSpam=false), 1=MEDIUM(isSpam=true), 2=HIGH(名称含 URL 等高风险)
  // 确保返回有效的整数或 undefined，避免 NaN
  let normalizedSpamCode: number | undefined = undefined
  if (tokenProjectData.spamCode !== null && tokenProjectData.spamCode !== undefined) {
    if (typeof tokenProjectData.spamCode === 'number') {
      // 验证是否为有效整数（非 NaN，有限值）
      if (!isNaN(tokenProjectData.spamCode) && isFinite(tokenProjectData.spamCode)) {
        normalizedSpamCode = Math.floor(tokenProjectData.spamCode) // 确保是整数
      }
    } else {
      // 尝试解析字符串为整数
      const parsed = parseInt(String(tokenProjectData.spamCode), 10)
      if (!isNaN(parsed) && isFinite(parsed)) {
        normalizedSpamCode = parsed
      }
    }
  }

  // ✅ 从 logo 对象中提取 logoUrl（如果存在），用于向后兼容
  let normalizedLogoUrl: string | undefined = undefined
  if (tokenProjectData.logoUrl) {
    normalizedLogoUrl = tokenProjectData.logoUrl
  } else if (
    tokenProjectData.logo &&
    typeof tokenProjectData.logo === 'object' &&
    'url' in tokenProjectData.logo
  ) {
    normalizedLogoUrl = (tokenProjectData.logo as { url?: string }).url
  }

  return {
    id: tokenProjectData.id, // ✅ 必需字段
    name: tokenProjectData.name ?? undefined,
    tokens: normalizedTokens, // ✅ 必需字段，已规范化
    description: tokenProjectData.description ?? undefined,
    descriptionTranslations: tokenProjectData.descriptionTranslations ?? undefined,
    twitterName: tokenProjectData.twitterName ?? undefined,
    homepageUrl: tokenProjectData.homepageUrl ?? undefined,
    logoUrl: normalizedLogoUrl, // ✅ 向后兼容字段（deprecated）
    logo: tokenProjectData.logo ?? undefined,
    smallLogo: tokenProjectData.smallLogo ?? undefined, // ✅ 向后兼容字段（deprecated）
    isSpam: normalizedIsSpam, // ✅ 必需字段，已规范化
    spamCode: normalizedSpamCode, // ✅ 已规范化（null -> undefined）
    safetyLevel: normalizedSafetyLevel, // ✅ 必需字段，已规范化
    // markets(currencies): 保持 undefined，由 TokenProject.markets resolver 按查询参数（如 token.graphql 的 currencies: [USD]）解析并缓存
    markets: undefined as ResolversParentTypes['TokenProject']['markets'],
  } as ResolversParentTypes['TokenProject']
}

/**
 * Convert PageInfo cursors from null to undefined for GraphQL Maybe types
 *
 * @param pageInfo - PageInfo object with potentially null cursors
 * @returns PageInfo with null cursors converted to undefined
 */
export function normalizePageInfoCursors<
  T extends { startCursor?: string | null; endCursor?: string | null },
>(pageInfo: T): T & { startCursor?: string | undefined; endCursor?: string | undefined } {
  return {
    ...pageInfo,
    startCursor: pageInfo.startCursor ?? undefined,
    endCursor: pageInfo.endCursor ?? undefined,
  } as T & { startCursor?: string | undefined; endCursor?: string | undefined }
}
