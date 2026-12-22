/**
 * Token Resolvers
 *
 * Resolves the following GraphQL types (as defined in schema.ts):
 * - Token (implements IContract) - Main token type with id, chain, address, project, market, feeData, protectionInfo, transactions
 * - TokenProject - Token project information with tokens, description, logo, markets
 * - TokenMarket - Token market data with price, TVL, volume, price history
 * - ProtectionInfo - Token protection information with result, attackTypes, blockaidFees
 * - BlockaidFees - Blockaid fee information
 * - FeeData - Fee data with sellFeeBps, buyFeeBps, and boolean flags (field-level validation)
 *
 * Also provides resolvers for shared types used by Token-related types:
 * - Amount - Amount type with value and currency (used by TokenMarket, TokenProjectMarket, etc.)
 * - TimestampedAmount - Amount with timestamp (used by TokenMarket.historicalVolume, etc.)
 * - TimestampedOhlc - OHLC data with timestamp (used by TokenMarket.ohlc)
 * - PriceHighLow - Price high/low data (used by TokenMarket.priceHighLow)
 */

import { getAddress } from 'ethers'
import type { GraphQLResolveInfo } from 'graphql'
import { getNamedType, GraphQLError } from 'graphql'
import { getChainFromChainId, getStablecoinSymbolByChain } from '../../constants/chainAddresses.js'
import { STABLECOIN_DECIMALS_BY_KEY } from '../../constants/tokenKeys.js'
import { getTokenInfo } from '../../services/quoteService.blockchain.js'
import {
  elapsedMonotonicMs,
  generateTimestamp,
  getCurrentTimestamp,
  getCurrentUnixTimestamp,
  getMonotonicMs,
} from '../../services/time-helpers/index.js'
import { Chain } from '../../types/chain.js'
import type {
  Amount as AmountDataSource,
  LocalTokenDataSource,
  PriceHighLow as PriceHighLowDataSource,
  TokenMarket as TokenMarketDataSource,
  TokenProject as TokenProjectDataSource,
} from '../../types/dataSource.types.js'
import type {
  Currency,
  Currency as CurrencyType,
  HistoryDuration,
  Maybe,
  PoolTransaction as PoolTransactionType,
  SafetyLevel,
} from '../../types/graphql.js'
import {
  Currency as CurrencyEnum,
  GraphQLTypename,
  HighLow as HighLowEnum,
  HistoryDuration as HistoryDurationEnum,
  PoolTransactionSortableField,
  ProtocolVersion as ProtocolVersionEnum,
  SafetyLevel as SafetyLevelEnum,
  TokenStandard as TokenStandardEnum,
} from '../../types/graphql.js'
import type {
  QueryTokenArgs,
  TokenMarketArgs,
  TokenMarketFullyDilutedValuationArgs,
  TokenMarketHistoricalTvlArgs,
  TokenMarketHistoricalVolumeArgs,
  TokenMarketOhlcArgs,
  TokenMarketPriceHighLowArgs,
  TokenMarketPriceHistoryArgs,
  TokenMarketPricePercentChangeArgs,
  TokenMarketTotalValueLockedArgs,
  TokenMarketVolumeArgs,
  TokenProjectMarketsArgs,
  TokenV2TransactionsArgs,
  TokenV3TransactionsArgs,
  TokenV4TransactionsArgs,
} from '../../types/graphql.queries.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { getLogoUrlForToken } from '../../utils/getLogoUrlForToken.js'
import { getLogger } from '../../utils/logger.js'
import { resolveClientLogoUrl } from '../../utils/logoUrl.js'
import { getChainApolloClientOptionsFromContext } from '../chainApolloClientOptionsFromContext.js'
import { getChainId } from '../client.js'
import type { GraphQLContext } from '../server.js'
import { resolveContractChain, resolveContractId } from '../services/contractService.js'
import { getTokenFeeData } from '../services/feeDataService.js'
import {
  buildProtectionInfoFromLocalSources,
  shouldResolveTokenProjectsNestedProtectionInfo,
} from '../services/protectionInfoLocalBuilder.js'
import { getTokenProtectionInfo } from '../services/protectionInfoService.js'
import {
  buildPricePercentChangeFromLocalSnapshot,
  buildVolumeFromLocalSnapshot,
  extractMaterializedPricePercentChange,
  getTokenFullyDilutedValuation,
  getTokenHistoricalTVL,
  getTokenHistoricalVolume,
  getTokenMarketCap,
  getTokenMarketData,
  getTokenOHLC,
  getTokenPriceHighLow,
  getTokenPriceHistory,
  getTokenPricePercentChange,
  getTokenVolume,
  prefetchUpstreamPriceHistoryForPercentChange,
} from '../services/tokenMarketService.js'
import { parseProjectId } from '../services/tokenProjectService.js'
import { getTokenTransactions } from '../services/transactionsService.js'
import { cleanUrl } from '../utils/cleanup.js'
import {
  currencyFromChainAndAddress,
  isNativeByChainAndAddress,
  isNativeCurrency,
} from '../utils/currencyResolver.js'
import {
  extractFieldArguments,
  extractFieldsFromInfo,
  hasRequestedField,
  shouldShortCircuitQueryField,
} from '../utils/extractFieldsFromInfo.js'
import { asValidatedGraphQLFeeData, hasMeaningfulLocalFeeData } from '../utils/feeDataGraphQL.js'
import {
  getCachedForResolvedField,
  getResolvedFieldCacheKey,
  lookupCachedForResolvedField,
} from '../utils/resolveFieldCache.js'
import {
  isSlowResolverOperation,
  resolverSlowWarnThresholdMs,
} from '../utils/resolverPerformanceThresholds.js'
import { decodeSporeTokenGlobalId } from '../utils/sporeTokenId.js'
import { synthesizeTokenProjectWithResolvedLogo } from '../utils/tokenProjectLogoFields.js'
import {
  AddressValidator,
  isSolanaChain,
  resolveGraphqlChainFromTokenFields,
  validateChain,
  type ErrorContext,
} from '../utils/validation.js'
import { FeeDataResolvers, formatFeeBpsForDisplay } from './FeeDataResolver.js'

/** 从父对象解析出的 Token 标识，用于统一从 parent/context 获取数据 */
export interface TokenIdentity {
  chain: Chain
  address: string
  id: string | undefined
}

/**
 * Identity input at the GraphQL / local-data boundary.
 *
 * Upstream generated `Token.address` is `Maybe<string>` = `string | undefined` (not `null`).
 * Local merged views and JSON wire payloads may still carry `null`; normalize here —
 * do not cast GraphQL `Token` parents to invent `null`.
 */
export type TokenIdentitySource = {
  id?: string | null
  chain?: Chain | string | null
  chainId?: unknown
  address?: string | null
}

function normalizeIdentityAddress(address: string | null | undefined): string | undefined {
  if (address == null) {
    return undefined
  }
  const trimmed = typeof address === 'string' ? address.trim() : String(address)
  if (trimmed === '' || trimmed.toLowerCase() === 'null') {
    return undefined
  }
  return trimmed
}

function isGraphQLErrorLike(error: unknown): error is GraphQLError {
  return (
    error instanceof GraphQLError ||
    (typeof error === 'object' &&
      error !== null &&
      'name' in error &&
      (error as { name: string }).name === 'GraphQLError')
  )
}

/**
 * Helper function to create error context for logging
 *
 * Creates an ErrorContext object that matches the GraphQLContext.errorContext structure.
 * Uses GraphQLContext.errorContext as base and enriches it with operation-specific data.
 */
export function createTokenResolverErrorContext(
  operation: string,
  params: Record<string, unknown>,
  graphQLContext?: GraphQLContext | Record<string, unknown>,
): ErrorContext {
  const base: Partial<ErrorContext> = {
    operation,
    ...params,
    timestamp: generateTimestamp('iso') as string,
  }

  if (!graphQLContext) {
    // Return minimal ErrorContext with required fields
    return {
      errorName: 'Error' as const,
      errorType: 'Error' as const,
      message: `Operation: ${operation}`,
      ...base,
    } as ErrorContext
  }

  // Full GraphQLContext: enrich from errorGraphQLContext + cacheDataSource.chain
  if (
    typeof graphQLContext === 'object' &&
    graphQLContext !== null &&
    'requestId' in graphQLContext &&
    'cacheDataSource' in graphQLContext
  ) {
    const ctx = graphQLContext as GraphQLContext
    return {
      ...(ctx.errorGraphQLContext ?? {}),
      ...base,
      operation,
      requestId: ctx.requestId,
      chain: ctx.cacheDataSource.chain,
      userId: ctx.userId,
      ipAddress: ctx.ipAddress,
      featureFlags: ctx.featureFlags,
      ...(ctx.graphQLContextData ?? {}),
    } as ErrorContext
  }

  // Otherwise, treat it as a generic context object to be merged
  return {
    errorName: 'Error' as const,
    errorType: 'Error' as const,
    message: `Operation: ${operation}`,
    ...base,
    ...(graphQLContext as Record<string, unknown>),
  } as ErrorContext
}

/**
 * 从父对象或 merged 视图统一解析 Token 标识（chain / address / id）。
 * 支持仅有 id（如 "ETHEREUM:0x..."、"base:0x..."、"1:0x..."）时从 id 解析出 chain 与 address。
 */
export function getTokenIdentity(source: TokenIdentitySource): TokenIdentity | undefined {
  let chain: Chain | undefined =
    resolveGraphqlChainFromTokenFields(source.chain, source.chainId) ?? undefined
  let address = normalizeIdentityAddress(source.address)
  const id = source.id ?? undefined

  if (id && typeof id === 'string' && id.includes(':')) {
    const parts = id.split(':')
    const first = parts[0]
    const rest = parts.slice(1).join(':')
    if (rest) {
      const restNormalized = normalizeIdentityAddress(rest)
      const chainIdNum = parseInt(first, 10)
      if (!isNaN(chainIdNum)) {
        const chainFromId = getChainFromChainId(chainIdNum)
        if (chainFromId) {
          chain = chain ?? chainFromId
          address = address ?? restNormalized
        }
      } else {
        const chainFromEnum = resolveGraphqlChainFromTokenFields(first, undefined)
        chain = chain ?? chainFromEnum ?? undefined
        address = address ?? restNormalized
      }
    }
  }
  if (!address && id && !id.includes(':')) {
    address = normalizeIdentityAddress(id)
  }

  // ✅ 支持原生 token：address 为空时仍返回 identity，下游通过 isChainOnlyForLookup 识别
  if (!chain) {
    return undefined
  }
  const effectiveAddress = address ?? ''
  const normalizedAddress = isSolanaChain(chain) ? effectiveAddress : effectiveAddress.toLowerCase()
  return { chain, address: normalizedAddress, id }
}

/**
 * Helper function to get local token data from context.tokenIndex
 * 使用 getTokenIdentity 统一从 parent 解析 chain/address，支持仅含 id 的 parent。
 * Returns LocalTokenDataSource if found, undefined otherwise
 */
function getLocalTokenFromContext(
  parent: ResolversParentTypes['Token'],
  graphQLContext: GraphQLContext,
): LocalTokenDataSource | undefined {
  // batchQueryTokens 等在 parent 上挂 _localData；feeData 等字段应优先用这份完整本地记录，避免仅依赖 tokenIndex 未写入时落到「全 0」外部 fee。
  const embedded = (parent as ResolversParentTypes['Token'] & { _localData?: LocalTokenDataSource })
    ._localData
  if (embedded) {
    return embedded
  }

  const identity = getTokenIdentity(parent)
  if (!identity) {
    return undefined
  }

  const { chain, address, id } = identity
  const addressKey = isSolanaChain(chain)
    ? `${chain}:${address}`
    : `${chain}:${address.toLowerCase()}`

  let localToken = graphQLContext.tokenIndex.get(addressKey)
  if (!localToken && id) {
    localToken = graphQLContext.tokenIndex.get(id.toLowerCase())
  }
  if (!localToken) {
    const searchAddress = isSolanaChain(chain) ? address : address.toLowerCase()
    for (const [key, token] of graphQLContext.tokenIndex.entries()) {
      if (key.includes(`:${searchAddress}`) || key === searchAddress) {
        // ✅ 必须匹配 chain，避免跨链错配（如 USDC 显示成 ETH 价格）
        const tokenChain = (token as LocalTokenDataSource).chain
        if (tokenChain && String(tokenChain).toUpperCase() === String(chain).toUpperCase()) {
          localToken = token
          break
        }
      }
    }
  }

  return localToken
}

/**
 * 从 context.unifiedDataSourceStructure.tokens 中按 parent 标识查找 token（复用 getTokenIdentity）。
 */
function getUnifiedTokenFromContext(
  parent: ResolversParentTypes['Token'],
  graphQLContext: GraphQLContext,
): LocalTokenDataSource | undefined {
  const identity = getTokenIdentity(parent)
  if (!identity || !graphQLContext.unifiedDataSourceStructure.tokens?.length) {
    return undefined
  }
  const { address } = identity
  return graphQLContext.unifiedDataSourceStructure.tokens.find((token) => {
    if (!token?.address) {
      return false
    }
    const tokenAddr = token.address.toLowerCase()
    const tokenId = (token.id ?? '').toLowerCase()
    return (
      tokenAddr === address ||
      tokenId === address ||
      tokenId.endsWith(`:${address}`) ||
      (identity.id && tokenId === identity.id.toLowerCase())
    )
  })
}

/**
 * 合并「父对象 + _localData + context.tokenIndex + context.unifiedDataSourceStructure」的 token 数据，
 * 供 symbol / decimals / name / project 等字段统一使用，保证所有字段都支持从父对象与 GraphQLContext 获取。
 */
function getMergedTokenFromParentAndContext(
  parent: ResolversParentTypes['Token'] & { _localData?: LocalTokenDataSource },
  graphQLContext: GraphQLContext,
): {
  id?: string | null
  chain?: Chain | null
  address?: string | null
  symbol?: string | null
  decimals?: number | null
  name?: string | null
  standard?: string | null
  project?: TokenProjectDataSource | null
} {
  const identity = getTokenIdentity(parent)
  const merged: {
    id?: string | null
    chain?: Chain | null
    address?: string | null
    symbol?: string | null
    decimals?: number | null
    name?: string | null
    standard?: string | null
    project?: TokenProjectDataSource | null
  } = {}

  if (parent.id) {
    merged.id = parent.id
  } else if (identity) {
    merged.id = `${identity.chain}:${identity.address}`
  }
  if (parent.chain) {
    merged.chain = parent.chain as Chain
  } else if (identity) {
    merged.chain = identity.chain
  }
  if (parent.address != null) {
    merged.address = parent.address
  } else if (identity) {
    merged.address = identity.address
  }

  if (parent.symbol != null && typeof parent.symbol === 'string' && parent.symbol.trim() !== '') {
    merged.symbol = parent.symbol.trim()
  }
  if (
    parent._localData?.symbol != null &&
    typeof parent._localData.symbol === 'string' &&
    parent._localData.symbol.trim() !== ''
  ) {
    merged.symbol = merged.symbol ?? parent._localData.symbol.trim()
  }
  if (parent.decimals != null && !isNaN(Number(parent.decimals))) {
    const v = typeof parent.decimals === 'string' ? parseInt(parent.decimals, 10) : parent.decimals
    if (v >= 0 && v <= 255) {
      merged.decimals = Math.floor(v)
    }
  }
  if (parent._localData?.decimals != null && !isNaN(Number(parent._localData.decimals))) {
    const v =
      typeof parent._localData.decimals === 'string'
        ? parseInt(parent._localData.decimals as string, 10)
        : parent._localData.decimals
    if (v >= 0 && v <= 255) {
      merged.decimals = merged.decimals ?? Math.floor(v)
    }
  }
  if (parent.name != null && typeof parent.name === 'string' && parent.name.trim() !== '') {
    merged.name = parent.name.trim()
  }
  if (
    parent._localData?.name != null &&
    typeof parent._localData.name === 'string' &&
    parent._localData.name.trim() !== ''
  ) {
    merged.name = merged.name ?? parent._localData.name.trim()
  }
  if (parent.project != null && typeof parent.project === 'object') {
    merged.project = parent.project as TokenProjectDataSource
  }
  if (parent._localData?.project != null) {
    merged.project = merged.project ?? (parent._localData.project as TokenProjectDataSource)
  }
  if (parent.standard != null && (parent.standard === 'NATIVE' || parent.standard === 'ERC20')) {
    merged.standard = parent.standard
  }
  if (
    parent._localData?.standard != null &&
    (parent._localData.standard === 'NATIVE' || parent._localData.standard === 'ERC20')
  ) {
    merged.standard = merged.standard ?? parent._localData.standard
  }

  const localToken = getLocalTokenFromContext(parent, graphQLContext)
  if (localToken) {
    if (
      merged.symbol == null &&
      localToken.symbol != null &&
      typeof localToken.symbol === 'string' &&
      localToken.symbol.trim() !== ''
    ) {
      merged.symbol = localToken.symbol.trim()
    }
    if (merged.decimals == null && localToken.decimals != null) {
      const v =
        typeof localToken.decimals === 'string'
          ? parseInt(localToken.decimals, 10)
          : localToken.decimals
      if (!isNaN(v) && v >= 0 && v <= 255) {
        merged.decimals = Math.floor(v)
      }
    }
    if (
      merged.name == null &&
      localToken.name != null &&
      typeof localToken.name === 'string' &&
      localToken.name.trim() !== ''
    ) {
      merged.name = localToken.name.trim()
    }
    if (merged.project == null && localToken.project) {
      merged.project = localToken.project as TokenProjectDataSource
    }
    if (
      merged.standard == null &&
      localToken.standard != null &&
      (localToken.standard === 'NATIVE' || localToken.standard === 'ERC20')
    ) {
      merged.standard = localToken.standard
    }
  }

  const unifiedToken = getUnifiedTokenFromContext(parent, graphQLContext)
  if (unifiedToken) {
    if (
      merged.symbol == null &&
      unifiedToken.symbol != null &&
      typeof unifiedToken.symbol === 'string' &&
      unifiedToken.symbol.trim() !== ''
    ) {
      merged.symbol = unifiedToken.symbol.trim()
    }
    if (merged.decimals == null && unifiedToken.decimals != null) {
      const v =
        typeof unifiedToken.decimals === 'string'
          ? parseInt(unifiedToken.decimals as string, 10)
          : unifiedToken.decimals
      if (!isNaN(v) && v >= 0 && v <= 255) {
        merged.decimals = Math.floor(v)
      }
    }
    if (
      merged.name == null &&
      unifiedToken.name != null &&
      typeof unifiedToken.name === 'string' &&
      unifiedToken.name.trim() !== ''
    ) {
      merged.name = unifiedToken.name.trim()
    }
    if (merged.project == null && unifiedToken.project) {
      merged.project = unifiedToken.project as TokenProjectDataSource
    }
    if (
      merged.standard == null &&
      unifiedToken.standard != null &&
      (unifiedToken.standard === 'NATIVE' || unifiedToken.standard === 'ERC20')
    ) {
      merged.standard = unifiedToken.standard
    }
  }

  return merged
}

/**
 * Helper function to get project info from GraphQLContext
 * Returns project info (chain, address, projectId) from context.tokenIndex
 */
function getProjectInfoFromContext(
  parent: ResolversParentTypes['TokenProject'] | ResolversParentTypes['Token'],
  graphQLContext: GraphQLContext,
): { chain?: Chain; address?: string; projectId?: string } | undefined {
  // ✅ 优先级 1: 从 parent.id 提取（格式: "CHAIN:ADDRESS" 或 legacy "1:ADDRESS"）
  if (parent.id && typeof parent.id === 'string' && parent.id.includes(':')) {
    const parts = parent.id.split(':')
    if (parts.length >= 2) {
      const chain = resolveGraphqlChainFromTokenFields(parts[0])
      const address = parts.slice(1).join(':')
      if (chain) {
        return { chain, address, projectId: `${chain}:${address}` }
      }
    }
  }

  // ✅ 优先级 2: 如果 parent 是 Token，从 context.tokenIndex 获取
  if ('chain' in parent && 'address' in parent && parent.chain && parent.address) {
    const localToken = getLocalTokenFromContext(
      parent as ResolversParentTypes['Token'],
      graphQLContext,
    )
    const resolvedParentChain =
      resolveGraphqlChainFromTokenFields(parent.chain) ?? (parent.chain as Chain)
    if (localToken?.project?.id) {
      const projectId = localToken.project.id.includes(':')
        ? (() => {
            const parts = localToken.project!.id!.split(':')
            const c = resolveGraphqlChainFromTokenFields(parts[0]) ?? resolvedParentChain
            return `${c}:${parts.slice(1).join(':')}`
          })()
        : `${resolvedParentChain}:${parent.address}`
      return {
        chain: resolvedParentChain,
        address: parent.address,
        projectId,
      }
    }
    // Fallback: construct projectId from chain and address
    return {
      chain: resolvedParentChain,
      address: parent.address,
      projectId: `${resolvedParentChain}:${parent.address}`,
    }
  }

  // ✅ 优先级 3: 如果 parent 是 TokenProject 但没有 id，尝试从 context.tokenIndex 查找
  // 通过遍历 tokenIndex 查找匹配的 project
  if (!('chain' in parent) && !('address' in parent)) {
    // This is TokenProject, try to find matching token in context
    for (const [key, localToken] of graphQLContext.tokenIndex.entries()) {
      if (
        localToken.project?.id === parent.id ||
        (parent.id && localToken.project?.id && localToken.project.id.includes(parent.id))
      ) {
        const parts = key.split(':')
        if (parts.length >= 2) {
          const chain = resolveGraphqlChainFromTokenFields(parts[0]) ?? (parts[0] as Chain)
          const address = parts.slice(1).join(':')
          const rawProjectId = localToken.project.id || key
          const projectId = rawProjectId.includes(':')
            ? (() => {
                const p = rawProjectId.split(':')
                const c = resolveGraphqlChainFromTokenFields(p[0]) ?? chain
                return `${c}:${p.slice(1).join(':')}`
              })()
            : rawProjectId
          return {
            chain,
            address,
            projectId,
          }
        }
      }
    }
  }

  return undefined
}

/**
 * 从 info 中提取当前解析器对应的 schema 类型与查询参数（RESOLVER_PARAMETERS_ANALYSIS / USE_INFO_PARAMETER_EXAMPLE）
 * 用于：只获取解析器对应 schema 的类型和查询参数、按请求子字段做条件加载。
 */
function getResolverFieldContext(info?: GraphQLResolveInfo): {
  fieldName: string | undefined
  returnTypeName: string | undefined
  requestedChildFields: string[]
  fieldArgsFromQuery: Record<string, unknown> | null
} {
  if (!info) {
    return {
      fieldName: undefined,
      returnTypeName: undefined,
      requestedChildFields: [],
      fieldArgsFromQuery: null,
    }
  }
  const fieldName = info.fieldName
  const returnType = info.returnType ? getNamedType(info.returnType) : null
  const returnTypeName =
    returnType && 'name' in returnType ? (returnType as { name: string }).name : undefined
  const fields = extractFieldsFromInfo(info)
  const requestedChildFields = [
    ...new Set(fields.map((f) => f.path[0]).filter(Boolean)),
  ] as string[]
  const fieldArgsFromQuery = fieldName ? extractFieldArguments(info, fieldName) : null
  return { fieldName, returnTypeName, requestedChildFields, fieldArgsFromQuery }
}

/** TokenProject 中仅需轻量数据的字段（不含 tokens / markets） */
const TOKEN_PROJECT_LIGHTWEIGHT_FIELDS = [
  'id',
  'name',
  'description',
  'descriptionTranslations',
  'twitterName',
  'homepageUrl',
  'logoUrl',
  'logo',
  'smallLogo',
  'isSpam',
  'spamCode',
  'safetyLevel',
] as const

/** TokenMarket 中仅需基础价格即可满足的请求字段 */
const TOKEN_MARKET_PRICE_ONLY_FIELDS = ['id', 'token', 'price', 'priceSource'] as const

/** 是否请求了 TokenProject 的 tokens 或 markets（需要完整 project / 批量服务） */
function needsFullProject(requestedChildFields: string[]): boolean {
  return requestedChildFields.some((f) => f === 'tokens' || f === 'markets')
}

/** 是否仅请求了 TokenProject 的轻量字段（不含 tokens / markets） */
function hasOnlyLightweightProjectFields(requestedChildFields: string[]): boolean {
  if (requestedChildFields.length === 0) {
    return true
  }
  const lightweightSet = new Set<string>(TOKEN_PROJECT_LIGHTWEIGHT_FIELDS)
  return requestedChildFields.every((f) => lightweightSet.has(f))
}

/** 是否仅请求了 TokenMarket 的 price 相关字段（可走 price-only 路径） */
function isPriceOnlyMarketRequest(requestedChildFields: string[]): boolean {
  if (requestedChildFields.length === 0) {
    return false
  }
  const priceOnlySet = new Set<string>(TOKEN_MARKET_PRICE_ONLY_FIELDS)
  return requestedChildFields.every((f) => priceOnlySet.has(f))
}

/** 是否请求了指定子字段之一 */
function hasAnyRequestedChildField(
  requestedChildFields: string[],
  fields: readonly string[],
): boolean {
  const set = new Set(fields)
  return requestedChildFields.some((f) => set.has(f))
}

/** 按 (chain, address) 去重 token 数组，与 tokenProjects 查询一致，避免前端重复 key */
function deduplicateTokensByChainAddress<T extends { chain?: string; address?: string | null }>(
  tokens: T[],
): T[] {
  if (!tokens?.length) {
    return tokens
  }
  const seen = new Set<string>()
  return tokens.filter((t) => {
    const key = `${t?.chain ?? ''}:${(t?.address ?? '').toString().toLowerCase()}`
    if (seen.has(key)) {
      return false
    }
    seen.add(key)
    return true
  })
}

/**
 * 仅当请求子字段为轻量（如 logo）时，从 context 构建最小 TokenProject，避免走 batch。
 * 与 schema TokenProject 字段对应：id, name, logo, description, ...
 */
function tryBuildMinimalTokenProjectFromContext(
  parent: ResolversParentTypes['Token'] & { _localData?: LocalTokenDataSource },
  graphQLContext: GraphQLContext,
  requestedChildFields: string[],
  baseProjectId: string,
  cacheKey: string,
): Maybe<ResolversParentTypes['TokenProject']> {
  const localToken = getLocalTokenFromContext(parent, graphQLContext)
  const localProject = localToken?.project as TokenProjectDataSource | undefined
  if (!localProject?.id) {
    const identity = getTokenIdentity(parent)
    if (!identity) {
      return undefined
    }
    const synthesized = synthesizeTokenProjectWithResolvedLogo({
      chain: identity.chain,
      address: identity.address,
      baseProjectId,
      name: parent.name ?? localToken?.name,
      symbol: parent.symbol ?? localToken?.symbol,
      rawLogoUrl: localProject?.logoUrl ?? localProject?.logo?.url,
    })
    if (!synthesized) {
      return undefined
    }
    const cacheTTL = graphQLContext.cacheDataSource.getTTLByKey(cacheKey)
    graphQLContext.cacheDataSource.setCached(cacheKey, synthesized, cacheTTL)
    return synthesized
  }

  const normalizedProjectId = localProject.id?.includes(':') ? localProject.id : baseProjectId
  let logo: Maybe<ResolversParentTypes['Image']> = undefined
  const needLogo =
    requestedChildFields.includes('logo') ||
    requestedChildFields.includes('logoUrl') ||
    requestedChildFields.includes('smallLogo')
  if (needLogo) {
    const rawLogoUrl =
      localProject.logoUrl || (localProject as { logo?: { url?: string } }).logo?.url
    let logoUrl = rawLogoUrl ? resolveClientLogoUrl(rawLogoUrl) ?? undefined : undefined
    if (!logoUrl && parent.address != null) {
      const identity = getTokenIdentity(parent)
      if (identity?.chain) {
        const chainId = Number(getChainId(identity.chain))
        const fallbackUrl = getLogoUrlForToken(chainId, parent.address, rawLogoUrl ?? undefined)
        logoUrl = fallbackUrl ? resolveClientLogoUrl(fallbackUrl) ?? undefined : undefined
      }
    }
    if (logoUrl) {
      logo = {
        url: logoUrl,
        __typename: GraphQLTypename.Image,
      } as ResolversParentTypes['Image']
    }
  }

  const projectResult = {
    id: normalizedProjectId,
    name: hasAnyRequestedChildField(requestedChildFields, ['name'])
      ? localProject.name ?? undefined
      : undefined,
    description: hasAnyRequestedChildField(requestedChildFields, ['description'])
      ? localProject.description ?? undefined
      : undefined,
    descriptionTranslations: hasAnyRequestedChildField(requestedChildFields, [
      'descriptionTranslations',
    ])
      ? (localProject as { descriptionTranslations?: unknown }).descriptionTranslations
      : undefined,
    twitterName: hasAnyRequestedChildField(requestedChildFields, ['twitterName'])
      ? localProject.twitterName ?? undefined
      : undefined,
    homepageUrl: hasAnyRequestedChildField(requestedChildFields, ['homepageUrl'])
      ? localProject.homepageUrl ?? undefined
      : undefined,
    logo: logo ?? undefined,
    logoUrl: logo ? (logo as { url: string }).url : undefined,
    isSpam: hasAnyRequestedChildField(requestedChildFields, ['isSpam'])
      ? localProject.isSpam ?? false
      : undefined,
    spamCode: hasAnyRequestedChildField(requestedChildFields, ['spamCode'])
      ? localProject.spamCode ?? undefined
      : undefined,
    safetyLevel: hasAnyRequestedChildField(requestedChildFields, ['safetyLevel'])
      ? (localProject.safetyLevel as SafetyLevel) ?? SafetyLevelEnum.Verified
      : undefined,
    tokens: [], // 轻量分支不加载 tokens，由 TokenProject.tokens resolver 按需解析
    __typename: GraphQLTypename.TokenProject,
  } as ResolversParentTypes['TokenProject']

  const cacheTTL = graphQLContext.cacheDataSource.getTTLByKey(cacheKey)
  graphQLContext.cacheDataSource.setCached(cacheKey, projectResult, cacheTTL)
  return projectResult
}

/** Sync identity for Token.project fast path (avoids await validateAndNormalizeAddress on hot path). */
function resolveProjectIdentityFromParent(
  parent: ResolversParentTypes['Token'],
): { chain: Chain; address: string; baseProjectId: string } | undefined {
  const identity = getTokenIdentity(parent)
  if (!identity) {
    return undefined
  }
  try {
    const chain = validateChain(identity.chain, 'chain')
    const effectiveRaw = identity.address
    if (!effectiveRaw || AddressValidator.isChainOnlyForLookup(effectiveRaw)) {
      const priceAddress = AddressValidator.getPriceAddress(chain, null)
      if (!priceAddress) {
        return undefined
      }
      return { chain, address: priceAddress, baseProjectId: `${chain}:${priceAddress}` }
    }
    const normalized =
      AddressValidator.normalizeToken(chain, effectiveRaw) ||
      AddressValidator.normalizeNative(chain, effectiveRaw) ||
      (isSolanaChain(chain)
        ? effectiveRaw.trim()
        : AddressValidator.sanitize(effectiveRaw) ?? undefined)
    if (!normalized) {
      return undefined
    }
    const address = isSolanaChain(chain) ? normalized : normalized.toLowerCase()
    return { chain, address, baseProjectId: `${chain}:${address}` }
  } catch {
    return undefined
  }
}

/**
 * Build TokenProject from parent / _localData / tokenIndex without batchQueryTokenProjects.
 * Returns undefined when no project data is available locally.
 */
function buildTokenProjectFromLocalContext(
  parent: ResolversParentTypes['Token'] & { _localData?: LocalTokenDataSource },
  graphQLContext: GraphQLContext,
  chain: Chain,
  address: string,
  baseProjectId: string,
  cacheKey: string,
  errorContext?: Record<string, unknown>,
): Maybe<ResolversParentTypes['TokenProject']> | undefined {
  const embeddedProject = parent._localData?.project as TokenProjectDataSource | undefined
  const localToken = embeddedProject
    ? parent._localData
    : getLocalTokenFromContext(parent, graphQLContext)
  const localProject = (embeddedProject ?? localToken?.project) as
    | TokenProjectDataSource
    | undefined
  if (!localProject) {
    const synthesized = synthesizeTokenProjectWithResolvedLogo({
      chain,
      address,
      baseProjectId,
      name: localToken?.name ?? parent.name ?? undefined,
      symbol: localToken?.symbol ?? parent.symbol ?? undefined,
      rawLogoUrl:
        (localToken as { logoURI?: string } | undefined)?.logoURI ??
        (localToken?.project as { logoUrl?: string; logo?: { url?: string } } | undefined)
          ?.logoUrl ??
        (localToken?.project as { logo?: { url?: string } } | undefined)?.logo?.url,
    })
    if (synthesized) {
      const cacheTTL = graphQLContext.cacheDataSource.getTTLByKey(cacheKey)
      graphQLContext.cacheDataSource.setCached(cacheKey, synthesized, cacheTTL)
      if (errorContext) {
        logResolver(graphQLContext, 'concise', 'Token.project', 'synthesized from local token')
      }
      return synthesized
    }
    return undefined
  }

  const normalizedProjectId = (() => {
    const raw = localProject.id && localProject.id.includes(':') ? localProject.id : baseProjectId
    if (typeof raw === 'string' && raw.includes(':')) {
      const parts = raw.split(':')
      const chainFromId = resolveGraphqlChainFromTokenFields(parts[0]) ?? chain
      return `${chainFromId}:${parts.slice(1).join(':')}`
    }
    return baseProjectId
  })()

  let logo: Maybe<ResolversParentTypes['Image']> = undefined
  let logoUrl: string | undefined = undefined

  const parentProject = parent.project as Maybe<ResolversParentTypes['TokenProject']> | undefined
  if (parentProject && typeof parentProject === 'object' && 'logo' in parentProject) {
    const parentLogo = parentProject.logo
    if (
      parentLogo &&
      typeof parentLogo === 'object' &&
      ('url' in parentLogo || 'id' in parentLogo)
    ) {
      logo = parentLogo as ResolversParentTypes['Image']
      logoUrl =
        'url' in parentLogo && typeof parentLogo.url === 'string' ? parentLogo.url : undefined
    }
  }

  if (!logo) {
    const rawLogoUrl = localProject.logoUrl || localProject.logo?.url
    logoUrl = rawLogoUrl ? resolveClientLogoUrl(rawLogoUrl) ?? undefined : undefined
    if (!logoUrl && parent.address != null) {
      const identity = getTokenIdentity(parent)
      if (identity?.chain) {
        const chainIdNum = Number(getChainId(identity.chain))
        const fallbackUrl = getLogoUrlForToken(chainIdNum, parent.address, rawLogoUrl ?? undefined)
        logoUrl = fallbackUrl ? resolveClientLogoUrl(fallbackUrl) ?? undefined : undefined
      }
    }
    if (logoUrl) {
      logo = {
        url: logoUrl,
        __typename: GraphQLTypename.Image,
      } as ResolversParentTypes['Image']
    }
  }

  const rawTokens = (localProject.tokens ?? []) as Array<{
    chain?: string | number
    address?: string | null
  }>
  const normalizedNestedTokens = rawTokens
    .map((t) => {
      const tokenChain = resolveGraphqlChainFromTokenFields(t.chain)
      if (!tokenChain) {
        return null
      }
      return { ...t, chain: tokenChain }
    })
    .filter((t): t is { chain: Chain; address?: string | null } => t != null)
  const projectResult = {
    id: normalizedProjectId,
    name: localProject.name || parent.name || undefined,
    safetyLevel: (localProject.safetyLevel || SafetyLevelEnum.Verified) as SafetyLevel,
    isSpam: localProject.isSpam || false,
    spamCode: localProject.spamCode ?? undefined,
    description: localProject.description ?? undefined,
    homepageUrl: localProject.homepageUrl ?? undefined,
    twitterName: localProject.twitterName ?? undefined,
    logo: logo || undefined,
    logoUrl: logoUrl || undefined,
    tokens: deduplicateTokensByChainAddress(normalizedNestedTokens),
    __typename: GraphQLTypename.TokenProject,
  } as ResolversParentTypes['TokenProject']

  const cacheTTL = graphQLContext.cacheDataSource.getTTLByKey(cacheKey)
  graphQLContext.cacheDataSource.setCached(cacheKey, projectResult, cacheTTL)
  if (errorContext) {
    logResolver(graphQLContext, 'concise', 'Token.project', 'from context')
  }
  return projectResult
}

/**
 * 按 GraphQLContext.logLevel 输出简洁或完整日志，便于在 context 中统一控制。
 * - off: 不输出
 * - concise: 仅一行，如 "[Token.project] cache HIT"
 * - debug: 完整上下文
 */
type TokenProjectMarketTokenQuery = {
  token: ResolversParentTypes['TokenProject']['tokens'][number]
  chain: Chain
  address: string
  localToken?: LocalTokenDataSource | null
}

/**
 * Schema TokenProjectMarket has tokenProject + market amounts only (no `token` field).
 * Nested field resolvers (priceHistory / pricePercentChange / priceHighLow) need a concrete
 * Token — same resolver-parent extension as PortfolioResolver.TokenProjectMarket.
 */
type TokenProjectMarketParent = ResolversParentTypes['TokenProjectMarket'] & {
  token?: ResolversParentTypes['Token']
}

function toTokenProjectMarketToken(
  entry: ResolversParentTypes['TokenProject']['tokens'][number],
  chain: Chain,
  address: string,
): ResolversParentTypes['Token'] {
  return {
    id: entry.id ?? `${chain}:${address}`,
    chain: entry.chain ?? chain,
    address: entry.address ?? address,
    symbol: entry.symbol ?? undefined,
    name: entry.name ?? undefined,
    decimals: entry.decimals ?? undefined,
    __typename: GraphQLTypename.Token,
  }
}

function amountCurrencyOr(fallback: Currency, currency?: Currency | string | null): Currency {
  if (typeof currency === 'string' && Object.values(CurrencyEnum).includes(currency as Currency)) {
    return currency as Currency
  }
  return fallback
}

function buildTokenProjectMarketParent(input: {
  id: string
  tokenProject: ResolversParentTypes['TokenProject']
  token: ResolversParentTypes['Token']
  currency: Currency
  price?: ResolversParentTypes['Amount'] | null
  marketCap?: ResolversParentTypes['Amount'] | null
  fullyDilutedValuation?: ResolversParentTypes['Amount'] | null
  pricePercentChange24h?: ResolversParentTypes['Amount'] | null
  priceHigh52w?: ResolversParentTypes['Amount'] | null
  priceLow52w?: ResolversParentTypes['Amount'] | null
}): TokenProjectMarketParent {
  return {
    id: input.id,
    tokenProject: input.tokenProject,
    token: input.token,
    currency: input.currency,
    price: input.price ?? undefined,
    marketCap: input.marketCap ?? undefined,
    fullyDilutedValuation: input.fullyDilutedValuation ?? undefined,
    pricePercentChange24h: input.pricePercentChange24h ?? undefined,
    priceHigh52w: input.priceHigh52w ?? undefined,
    priceLow52w: input.priceLow52w ?? undefined,
    __typename: GraphQLTypename.TokenProjectMarket,
  }
}

function appendTokenProjectMarketQueriesFromParentTokens(
  parent: ResolversParentTypes['TokenProject'],
  tokenQueries: TokenProjectMarketTokenQuery[],
  scopedChain?: Chain,
): void {
  if (tokenQueries.length > 0 || !parent.tokens?.length) {
    return
  }
  for (const token of parent.tokens) {
    if (!token?.chain) {
      continue
    }
    const chain = resolveGraphqlChainFromTokenFields(token.chain)
    if (!chain) {
      continue
    }
    if (scopedChain && chain !== scopedChain) {
      continue
    }
    const addressRaw =
      token.address ||
      (typeof token.id === 'string' && token.id.includes(':')
        ? token.id.split(':').slice(1).join(':')
        : undefined)
    if (!addressRaw) {
      continue
    }
    const address = chain === Chain.Solana ? addressRaw : addressRaw.toLowerCase()
    tokenQueries.push({ token, chain, address })
  }
}

function logResolver(
  ctx: GraphQLContext,
  level: 'concise' | 'debug',
  operation: string,
  message: string,
  data?: Record<string, unknown>,
): void {
  const mode = ctx.logLevel ?? (ctx.shouldLogDebug ? 'debug' : 'off')
  if (mode === 'off') {
    return
  }
  if (level === 'concise') {
    getLogger().debug(`[${operation}] ${message}`)
    return
  }
  if (level === 'debug' && mode === 'debug') {
    getLogger().debug(message, data ?? {})
  }
}

/**
 * Helper function to log error with full context
 */
function logErrorWithContext(
  operation: string,
  error: unknown,
  graphQLContext: GraphQLContext,
): void {
  const errorMessage = error instanceof Error ? error.message : String(error)
  const errorStack = error instanceof Error ? error.stack : undefined
  const isValidationError = error instanceof AddressValidator.ValidationError

  getLogger().error(`TokenResolver: ${operation} failed`, {
    ...graphQLContext.graphQLContextData,
    requestId: graphQLContext.requestId,
    chain: graphQLContext.cacheDataSource?.chain,
    userId: graphQLContext.userId,
    ipAddress: graphQLContext.ipAddress,
    featureFlags: graphQLContext.featureFlags,
    error: errorMessage,
    errorType: error instanceof Error ? error.constructor.name : typeof error,
    validationError: isValidationError,
    stack: errorStack,
  })
}

/**
 * Helper function to measure and log performance
 */
async function measurePerformance<T>(
  operation: string,
  fn: () => Promise<T>,
  graphQLContext: GraphQLContext,
): Promise<T> {
  const startMark = getMonotonicMs()
  try {
    const result = await fn()
    const duration = Math.round(elapsedMonotonicMs(startMark))

    if (isSlowResolverOperation(duration)) {
      getLogger().warn(`TokenResolver: ${operation} took ${duration}ms (slow)`, {
        ...(graphQLContext.graphQLContextData || {}),
        requestId: graphQLContext.requestId,
        chain: graphQLContext.cacheDataSource?.chain,
        userId: graphQLContext.userId,
        ipAddress: graphQLContext.ipAddress,
        featureFlags: graphQLContext.featureFlags,
        duration,
        thresholdMs: resolverSlowWarnThresholdMs(),
      })
    } else if (duration > 100) {
      logResolver(graphQLContext, 'concise', operation, `completed in ${duration}ms`)
    }

    return result
  } catch (error) {
    // 预期内的字段级 GraphQLError 由执行引擎写入响应 errors[]，避免重复打 TokenResolver error 日志
    if (isGraphQLErrorLike(error)) {
      throw error
    }
    const duration = Math.round(elapsedMonotonicMs(startMark))
    getLogger().error(`TokenResolver: ${operation} failed after ${duration}ms`, {
      ...(graphQLContext.graphQLContextData || {}),
      requestId: graphQLContext.requestId,
      chain: graphQLContext.cacheDataSource?.chain,
      userId: graphQLContext.userId,
      ipAddress: graphQLContext.ipAddress,
      featureFlags: graphQLContext.featureFlags,
      duration,
      error: error instanceof Error ? error.message : String(error),
      errorType: error instanceof Error ? error.constructor.name : typeof error,
      stack: error instanceof Error ? error.stack : undefined,
    })
    throw error
  }
}

/**
 * 若为已知稳定币（按 chain + address），返回规范 decimals（如 USDC=6）；否则返回 rawDecimals。
 * 用于 GraphQL Token.decimals 解析，避免子图/RPC 返回 18 导致前端显示错误价格（如 1 ETH = 306591000 USDC）。
 */
function applyStablecoinDecimals(
  chain: Chain | null | undefined,
  address: string | null | undefined,
  rawDecimals: number,
): number {
  if (chain == null || address == null || typeof address !== 'string' || address.trim() === '') {
    return rawDecimals
  }
  const key = getStablecoinSymbolByChain(chain, address)
  if (key && key in STABLECOIN_DECIMALS_BY_KEY) {
    return STABLECOIN_DECIMALS_BY_KEY[key]
  }
  return rawDecimals
}

/**
 * Validate history duration
 *
 * Ensures the provided duration is one of the valid HistoryDuration values.
 * Used across multiple TokenMarket resolvers.
 *
 * @param duration - The duration to validate
 * @param context - Error context for logging
 * @param operation - Operation name for error messages
 * @returns True if valid, false otherwise
 */
/**
 * Validate history duration
 *
 * Ensures the provided duration is one of the valid HistoryDuration values.
 * Used across multiple TokenMarket resolvers.
 *
 * @param duration - The duration to validate
 * @param context - Error context for logging
 * @param operation - Operation name for error messages
 * @param options - Optional configuration
 * @param options.allowShortDurations - If false, excludes FIVE_MINUTE and HOUR (default: true)
 * @returns True if valid, false otherwise
 */
function validateHistoryDuration(
  duration: HistoryDuration,
  graphQLContext: GraphQLContext,
  operation: string,
  options?: { allowShortDurations?: boolean },
): boolean {
  const allowShortDurations = options?.allowShortDurations !== false // Default to true

  // Get all valid durations from enum (consistent with type definition)
  const allValidDurations = Object.values(HistoryDurationEnum) as HistoryDuration[]

  // Historical data supports all durations (FiveMinute and Hour will be auto-downgraded to Day)
  // Order matches the enum definition: Day, FiveMinute, Hour, Max, Month, Week, Year
  const historicalDataDurations: HistoryDuration[] = [
    HistoryDurationEnum.Day,
    HistoryDurationEnum.FiveMinute,
    HistoryDurationEnum.Hour,
    HistoryDurationEnum.Max,
    HistoryDurationEnum.Month,
    HistoryDurationEnum.Week,
    HistoryDurationEnum.Year,
  ]

  // Determine which set of durations to use
  const validDurations = allowShortDurations ? allValidDurations : historicalDataDurations

  // First check if it's a valid duration at all
  if (!validDurations.includes(duration)) {
    getLogger().warn(
      `TokenMarket.${operation}: Invalid duration ${duration} (only ${validDurations.join(
        ', ',
      )} are supported)`,
      { ...graphQLContext.graphQLContextData, duration },
    )
    return false
  }

  return true
}

/**
 * Validate history duration for historical data fields (historicalTvl, historicalVolume, historicalPrice)
 * All durations are accepted, but FIVE_MINUTE and HOUR will be auto-downgraded to DAY when fetching data
 *
 * This is a convenience wrapper around validateHistoryDuration with allowShortDurations=false
 * Note: historicalDataDurations now includes all enum values, but short durations are handled via mapToSupportedHistoricalDuration
 */
function validateHistoricalDataDuration(
  duration: HistoryDuration,
  graphQLContext: GraphQLContext,
  operation: string,
): boolean {
  return validateHistoryDuration(duration, graphQLContext, operation, {
    allowShortDurations: false,
  })
}

async function validateAndNormalizeAddress(
  rawAddress: string | null | undefined,
  chain: Chain,
  graphQLContext: GraphQLContext,
  operation: string,
): Promise<string | undefined> {
  let effectiveRaw: string =
    typeof rawAddress === 'string'
      ? rawAddress.trim()
      : rawAddress != null
      ? String(rawAddress)
      : ''

  // Spore Token global id (plain or base64 Token:CHAIN:address / Token:CHAIN_null) — not an EVM address
  const sporeTokenId = decodeSporeTokenGlobalId(effectiveRaw)
  if (sporeTokenId) {
    if (!sporeTokenId.address || sporeTokenId.address === 'null') {
      const priceAddress = AddressValidator.getPriceAddress(chain, null)
      if (!priceAddress) {
        logResolver(graphQLContext, 'debug', operation, 'No price lookup address for chain', {
          chain,
        })
        return undefined
      }
      return priceAddress
    }
    effectiveRaw = sporeTokenId.address
  } else if (effectiveRaw.includes(':')) {
    // ✅ Extract address from token id format "chainId:address" / "CHAIN:address" (e.g. "1:DEFAULT_NATIVE_ADDRESS" -> address)
    const parts = effectiveRaw.split(':')
    if (parts.length >= 2) {
      effectiveRaw = parts.slice(1).join(':').trim()
    }
  }

  // ✅ 取价用地址统一走 getPriceFetchAddress：仅根据实际查询参数 (chain, address) 返回价格 API 所用地址
  if (!effectiveRaw) {
    const priceAddress = AddressValidator.getPriceAddress(chain, null)
    if (!priceAddress) {
      logResolver(graphQLContext, 'debug', operation, 'No price lookup address for chain', {
        chain,
      })
      return undefined
    }
    return priceAddress
  }

  // ✅ Use AddressValidator.normalizeToken to handle stablecoin symbols (USDC, USDT, etc.) and native placeholders
  // This function supports:
  // - Native token placeholders ('NATIVE', 'native') -> chain native address
  // - Stablecoin symbols ('USDC', 'USDT', 'DAI', 'BUSD', 'USDB', 'cUSD') -> stablecoin address
  // - Regular addresses -> normalized address
  const normalizedAddress = AddressValidator.normalizeToken(chain, effectiveRaw)
  if (normalizedAddress) {
    const currency = currencyFromChainAndAddress(chain, normalizedAddress)
    if (currency && isNativeCurrency(currency)) {
      const priceAddress = currency.wrapped?.address
      if (!priceAddress) {
        logResolver(graphQLContext, 'debug', operation, 'No price lookup address for chain', {
          chain,
        })
        return undefined
      }
      return priceAddress
    }

    // For stablecoins and other tokens, use the normalized address
    // Validate the normalized address
    try {
      return await AddressValidator.validateForChain(normalizedAddress, chain, 'address')
    } catch (error) {
      // If validation fails, try sanitizeAddress as fallback for non-Solana chains
      if (!isSolanaChain(chain)) {
        const sanitized = AddressValidator.sanitize(normalizedAddress) || undefined
        if (!sanitized) {
          logResolver(
            graphQLContext,
            'debug',
            operation,
            'Invalid address format after sanitization',
            {},
          )
        }
        return sanitized
      } else {
        logResolver(graphQLContext, 'debug', operation, 'Invalid Solana address format', {
          address: normalizedAddress,
          error: error instanceof Error ? error.message : String(error),
        })
        return undefined
      }
    }
  }

  const currencyRaw = currencyFromChainAndAddress(chain, effectiveRaw)
  if (currencyRaw && isNativeCurrency(currencyRaw)) {
    const priceAddress = currencyRaw.wrapped?.address
    if (!priceAddress) {
      logResolver(graphQLContext, 'debug', operation, 'No price lookup address for chain', {
        chain,
      })
      return undefined
    }
    return priceAddress
  }

  // For non-native tokens, validate the address directly
  try {
    return await AddressValidator.validateForChain(effectiveRaw, chain, 'address')
  } catch (error) {
    // If validation fails, try sanitizeAddress as fallback for non-Solana chains
    if (!isSolanaChain(chain)) {
      const sanitized = AddressValidator.sanitize(effectiveRaw) || undefined
      if (!sanitized) {
        logResolver(
          graphQLContext,
          'debug',
          operation,
          'Invalid address format after sanitization',
          {},
        )
      }
      return sanitized
    } else {
      logResolver(graphQLContext, 'debug', operation, 'Invalid Solana address format', {
        address: effectiveRaw,
        error: error instanceof Error ? error.message : String(error),
      })
      return undefined
    }
  }
}

/**
 * Unified cache helper with error handling
 *
 * Provides consistent caching pattern across all resolvers:
 * - Checks cache first
 * - Sets cache on successful fetch
 * - Handles cache key generation
 * - Logs cache hits/misses
 *
 * @param cacheKey - The cache key to use
 * @param context - Error context for logging
 * @param fetchFn - Function to fetch data if cache miss
 * @param ttl - Cache TTL in seconds (optional, uses getTTLByKeySync if not provided)
 * @returns Cached or freshly fetched data
 */
/**
 * ✅ Validate Amount object to ensure it doesn't contain NaN/Infinity
 * 使用 unknown 类型而不是 any，确保类型安全
 */
function validateAmountForCache(
  amount: unknown,
  cacheKey: string,
  graphQLContext: GraphQLContext,
): unknown {
  if (!amount || typeof amount !== 'object') {
    return amount
  }

  // Check if it's an Amount-like object with a value property
  if (
    amount !== null &&
    'value' in amount &&
    typeof (amount as Record<string, unknown>).value === 'number'
  ) {
    const value = (amount as { value: number }).value
    if (isNaN(value) || !isFinite(value)) {
      getLogger().warn(
        'TokenResolver.withCache: Invalid Amount value (NaN/Infinity) in cached data, clearing cache',
        {
          ...graphQLContext.graphQLContextData,
          requestId: graphQLContext.requestId,
          chain: graphQLContext.cacheDataSource?.chain,
          userId: graphQLContext.userId,
          ipAddress: graphQLContext.ipAddress,
          featureFlags: graphQLContext.featureFlags,
          cacheKey,
          originalValue: value,
        },
      )
      return null // Return null to trigger cache miss and refetch
    }
  }

  // Recursively validate nested objects
  if (Array.isArray(amount)) {
    return amount.map((item) => validateAmountForCache(item, cacheKey, graphQLContext))
  }

  const validated: Record<string, unknown> = {}
  let hasInvalidValue = false
  const amountObj = amount as Record<string, unknown>

  for (const [key, value] of Object.entries(amountObj)) {
    if (typeof value === 'number' && (isNaN(value) || !isFinite(value))) {
      hasInvalidValue = true
      validated[key] = undefined
    } else if (typeof value === 'object' && value !== null) {
      const validatedValue = validateAmountForCache(value, cacheKey, graphQLContext)
      if (validatedValue === null && value !== null) {
        hasInvalidValue = true
      }
      validated[key] = validatedValue
    } else {
      validated[key] = value
    }
  }

  if (hasInvalidValue) {
    getLogger().warn(
      'TokenResolver.withCache: Invalid values (NaN/Infinity) detected in cached data, clearing cache',
      {
        ...graphQLContext.graphQLContextData,
        requestId: graphQLContext.requestId,
        chain: graphQLContext.cacheDataSource?.chain,
        userId: graphQLContext.userId,
        ipAddress: graphQLContext.ipAddress,
        featureFlags: graphQLContext.featureFlags,
        cacheKey,
      },
    )
    return null // Return null to trigger cache miss and refetch
  }

  return validated
}

async function CacheHelper<T>(
  cacheKey: string,
  graphQLContext: GraphQLContext,
  fetchFn: () => Promise<T>,
  ttl?: number,
): Promise<T> {
  // Use caching functions from context, fallback to no-op if unavailable
  const getCachedFn: <R>(key: string) => R | null =
    graphQLContext?.cacheDataSource?.getCached?.bind(graphQLContext.cacheDataSource) ?? (() => null)
  const setCachedFn: <R>(key: string, value: R, ttl?: number) => void =
    graphQLContext?.cacheDataSource?.setCached?.bind(graphQLContext.cacheDataSource) ?? (() => {})
  const clearCacheKeyFn: (key: string) => void =
    graphQLContext?.cacheDataSource?.clearCacheKey?.bind(graphQLContext.cacheDataSource) ??
    (() => {})

  // Check cache first
  const cached = getCachedFn<T>(cacheKey)
  if (cached !== null && cached !== undefined) {
    // ✅ Validate cached data to ensure it doesn't contain NaN/Infinity
    // This prevents GraphQL Float errors from cached data
    const validatedCached = validateAmountForCache(cached, cacheKey, graphQLContext)
    if (validatedCached === null) {
      logResolver(graphQLContext, 'concise', 'TokenResolver.cache', 'HIT invalid, refetching')
      clearCacheKeyFn(cacheKey as string)
    } else {
      logResolver(graphQLContext, 'concise', 'TokenResolver.cache', 'HIT')
      return validatedCached as T
    }
  }

  logResolver(graphQLContext, 'concise', 'TokenResolver.cache', 'MISS')

  // Fetch data
  const data = await fetchFn()

  // ✅ Validate data before caching to prevent NaN/Infinity from being cached
  // This is critical to prevent GraphQL Float errors
  if (data !== null && data !== undefined) {
    const validatedData = validateAmountForCache(data, cacheKey, graphQLContext)
    if (validatedData === null) {
      // Data contains invalid values, don't cache and return undefined/null
      getLogger().warn(
        `TokenResolver.withCache: Fetched data contains invalid values (NaN/Infinity), not caching`,
        {
          ...graphQLContext.graphQLContextData,
          requestId: graphQLContext.requestId,
          chain: graphQLContext.cacheDataSource?.chain,
          userId: graphQLContext.userId,
          ipAddress: graphQLContext.ipAddress,
          featureFlags: graphQLContext.featureFlags,
          cacheKey,
        },
      )
      return undefined as T
    }

    // Only cache validated data
    const cacheTTL =
      ttl ??
      graphQLContext?.cacheDataSource?.getTTLByKey(cacheKey) ??
      graphQLContext?.cacheDataSource?.CACHE_TTL.TOKEN
    setCachedFn(cacheKey as string, validatedData as unknown as T, cacheTTL as number)
    return validatedData as T
  }

  return data
}

/**
 * Extract and validate token information from TokenMarket parent
 *
 * This helper extracts common token validation logic used across
 * all TokenMarket resolvers, reducing code duplication.
 *
 * @param parent - TokenMarket parent object
 * @param graphQLContext - GraphQL context for logging
 * @param operation - Operation name for error messages
 * @returns Validated token info or undefined if validation fails
 */
async function extractTokenMarketInfo(
  parent: ResolversParentTypes['TokenMarket'],
  graphQLContext: GraphQLContext,
  operation: string,
): Promise<{ chain: Chain; address: string; currency: Currency } | undefined> {
  const token = parent.token
  if (!token) {
    logResolver(graphQLContext, 'concise', `TokenMarket.${operation}`, 'missing token')
    return undefined
  }

  if (!token.chain || (!token.address && !token.id)) {
    logResolver(graphQLContext, 'concise', `TokenMarket.${operation}`, 'missing token fields')
    return undefined
  }

  const chain = validateChain(token.chain, 'chain')

  // Use unified address validation helper
  const address = await validateAndNormalizeAddress(
    token.address || token.id,
    chain,
    graphQLContext,
    operation,
  )

  if (!address) {
    logResolver(graphQLContext, 'concise', `TokenMarket.${operation}`, 'invalid address')
    return undefined
  }

  const currency = (parent.price?.currency || 'USD') as Currency

  return { chain, address, currency }
}

/**
 * Unified error handler for resolver try-catch blocks
 *
 * Provides consistent error handling pattern:
 * - Logs ValidationError separately (expected errors)
 * - Logs other errors with full context
 * - Always returns undefined for graceful degradation
 *
 * @param operation - Operation name for error messages
 * @param error - The error that occurred
 * @param graphQLContext - GraphQL context for logging
 * @returns Always returns Maybe<ResolversParentTypes['TokenMarket']['volume']>
 */
function handleResolverError(
  operation: string,
  error: unknown,
  graphQLContext: GraphQLContext,
): undefined {
  if (error instanceof AddressValidator.ValidationError) {
    logErrorWithContext(operation, error, graphQLContext)
    return undefined
  }
  logErrorWithContext(operation, error, graphQLContext)
  return undefined
}

export const TokenResolvers = {
  Token: {
    /**
     * Resolve Token.id field (IContract)
     * 统一从父对象 + Context 取数据，id 格式由 contractService.resolveContractId 生成，与缓存键一致 "CHAIN:ADDRESS"。
     */
    id: (
      parent: ResolversParentTypes['Token'] & { _localData?: LocalTokenDataSource },
      _args: QueryTokenArgs,
      graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo,
    ): Maybe<ResolversParentTypes['Token']['id']> => {
      const merged = getMergedTokenFromParentAndContext(parent, graphQLContext)
      if (merged.id != null && typeof merged.id === 'string' && merged.id.trim() !== '') {
        return merged.id.trim() as ResolversParentTypes['Token']['id']
      }
      const identity = getTokenIdentity(parent)
      if (identity) {
        return resolveContractId(
          identity.chain,
          identity.address,
        ) as ResolversParentTypes['Token']['id']
      }
      if (parent.address != null && typeof parent.address === 'string') {
        const chain = resolveContractChain(
          parent.chain ?? graphQLContext.cacheDataSource?.chain,
          'Token.id',
        )
        return resolveContractId(chain, parent.address) as ResolversParentTypes['Token']['id']
      }
      return `token_${getCurrentTimestamp()}` as ResolversParentTypes['Token']['id']
    },

    /**
     * Resolve Token.chain field (from IContract interface)
     * 统一由 contractService.resolveContractChain 返回合法 Chain；无 chain 时抛错以满足 schema Chain!。
     */
    chain: (
      parent: ResolversParentTypes['Token'] & { _localData?: LocalTokenDataSource },
      _args: QueryTokenArgs,
      graphQLContext: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): ResolversParentTypes['Token']['chain'] => {
      getResolverFieldContext(info)
      const merged = getMergedTokenFromParentAndContext(parent, graphQLContext)
      const rawChain =
        merged.chain ?? getTokenIdentity(parent)?.chain ?? graphQLContext.cacheDataSource?.chain
      if (rawChain == null || (typeof rawChain === 'string' && rawChain.trim() === '')) {
        throw new AddressValidator.ValidationError('chain', undefined, 'Token chain is required')
      }
      return resolveContractChain(rawChain, 'Token.chain') as ResolversParentTypes['Token']['chain']
    },

    /**
     * Resolve Token.address field (from IContract interface)
     *
     * Data priority (aligned with id / chain / decimals):
     *   1. merged view (parent + _localData + context) via getMergedTokenFromParentAndContext
     *   2. getTokenIdentity on that merged view — derives address from id when omitted (pool nested tokens)
     */
    address: (
      parent: ResolversParentTypes['Token'] & { _localData?: LocalTokenDataSource },
      _args: QueryTokenArgs,
      graphQLContext: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Maybe<ResolversParentTypes['Token']['address']> => {
      getResolverFieldContext(info)
      const merged = getMergedTokenFromParentAndContext(parent, graphQLContext)
      const identity = getTokenIdentity({
        id: merged.id ?? parent.id,
        chain: merged.chain ?? parent.chain,
        chainId: (parent as { chainId?: unknown }).chainId,
        address: merged.address ?? parent.address,
      })
      const raw = normalizeIdentityAddress(merged.address ?? parent.address ?? identity?.address)
      if (raw == null) {
        return undefined
      }
      const chain = merged.chain ?? parent.chain ?? identity?.chain
      if (chain && isSolanaChain(chain)) {
        return raw as Maybe<ResolversParentTypes['Token']['address']>
      }
      const sanitized = AddressValidator.sanitize(raw)
      if (!sanitized) {
        return undefined
      }
      try {
        return getAddress(sanitized) as Maybe<ResolversParentTypes['Token']['address']>
      } catch {
        return sanitized as Maybe<ResolversParentTypes['Token']['address']>
      }
    },

    /**
     * Resolve Token.decimals field
     *
     * Schema: type Token { decimals: Int } (optional, 0-255)
     *
     * Data priority (与 id/chain/address 一致：先父对象，再 merged，再 fallback):
     *   1. parent.decimals（父对象已有时直接返回）
     *   2. getMergedTokenFromParentAndContext：parent._localData → context.tokenIndex → context.unifiedDataSourceStructure
     *   3. getTokenInfo(chainId, address)（quoteService.blockchain：local → cache → chainAddresses → RPC）
     */
    decimals: async (
      parent: ResolversParentTypes['Token'] & { _localData?: LocalTokenDataSource },
      _args: QueryTokenArgs,
      graphQLContext: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<Maybe<ResolversParentTypes['Token']['decimals']>> => {
      getResolverFieldContext(info)
      const identity = getTokenIdentity(parent)
      if (parent.decimals != null && !isNaN(Number(parent.decimals))) {
        const v =
          typeof parent.decimals === 'string' ? parseInt(parent.decimals, 10) : parent.decimals
        if (!isNaN(v) && v >= 0 && v <= 255) {
          const corrected = applyStablecoinDecimals(
            identity?.chain,
            identity?.address ?? parent.address,
            Math.floor(v),
          )
          return corrected as Maybe<ResolversParentTypes['Token']['decimals']>
        }
      }
      const merged = getMergedTokenFromParentAndContext(parent, graphQLContext)
      const chain = merged.chain ?? parent.chain ?? identity?.chain
      const address = merged.address ?? parent.address ?? identity?.address
      if (
        merged.decimals != null &&
        !isNaN(merged.decimals) &&
        merged.decimals >= 0 &&
        merged.decimals <= 255
      ) {
        const corrected = applyStablecoinDecimals(chain, address, Math.floor(merged.decimals))
        return corrected as Maybe<ResolversParentTypes['Token']['decimals']>
      }
      if (
        chain != null &&
        address != null &&
        typeof address === 'string' &&
        address.trim() !== ''
      ) {
        try {
          const resolvedChain =
            resolveGraphqlChainFromTokenFields(chain) ??
            resolveContractChain(chain, 'Token.decimals')
          const chainId = Number(getChainId(resolvedChain))
          const tokenInfo = await getTokenInfo(address.trim(), chainId)
          const d = tokenInfo?.decimals
          if (d != null && !isNaN(d) && d >= 0 && d <= 255) {
            const corrected = applyStablecoinDecimals(chain, address, Math.floor(d))
            return corrected as Maybe<ResolversParentTypes['Token']['decimals']>
          }
        } catch {
          logResolver(graphQLContext, 'concise', 'Token.decimals', 'getTokenInfo fallback failed')
        }
      }
      logResolver(graphQLContext, 'concise', 'Token.decimals', 'missing')
      return undefined
    },

    /**
     * Resolve Token.name field
     *
     * Schema: type Token { name: String } (optional)
     * Data priority: 1) parent.name 2) merged (_localData → tokenIndex → unifiedDataSource) 3) getTokenInfo fallback.
     */
    name: async (
      parent: ResolversParentTypes['Token'] & { _localData?: LocalTokenDataSource },
      _args: QueryTokenArgs,
      graphQLContext: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<Maybe<ResolversParentTypes['Token']['name']>> => {
      getResolverFieldContext(info)
      if (parent.name != null && typeof parent.name === 'string' && parent.name.trim() !== '') {
        return parent.name.trim() as Maybe<ResolversParentTypes['Token']['name']>
      }
      const merged = getMergedTokenFromParentAndContext(parent, graphQLContext)
      if (merged.name != null && typeof merged.name === 'string' && merged.name.trim() !== '') {
        return merged.name.trim() as Maybe<ResolversParentTypes['Token']['name']>
      }
      const chain = merged.chain ?? parent.chain ?? getTokenIdentity(parent)?.chain
      const address = merged.address ?? parent.address
      if (
        chain != null &&
        address != null &&
        typeof address === 'string' &&
        address.trim() !== ''
      ) {
        try {
          const resolvedChain =
            resolveGraphqlChainFromTokenFields(chain) ?? resolveContractChain(chain, 'Token.name')
          const chainId = Number(getChainId(resolvedChain))
          const tokenInfo = await getTokenInfo(address.trim(), chainId)
          if (
            tokenInfo?.name != null &&
            typeof tokenInfo.name === 'string' &&
            tokenInfo.name.trim() !== ''
          ) {
            return tokenInfo.name.trim() as Maybe<ResolversParentTypes['Token']['name']>
          }
        } catch {
          logResolver(graphQLContext, 'concise', 'Token.name', 'getTokenInfo fallback failed')
        }
      }
      logResolver(graphQLContext, 'concise', 'Token.name', 'missing')
      return undefined
    },

    /**
     * Resolve Token.symbol field
     *
     * Schema: type Token { symbol: String } (optional)
     * Data priority: 1) parent.symbol 2) merged (_localData → tokenIndex → unifiedDataSource) 3) getTokenInfo fallback.
     */
    symbol: async (
      parent: ResolversParentTypes['Token'] & { _localData?: LocalTokenDataSource },
      _args: QueryTokenArgs,
      graphQLContext: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<Maybe<ResolversParentTypes['Token']['symbol']>> => {
      getResolverFieldContext(info)
      if (
        parent.symbol != null &&
        typeof parent.symbol === 'string' &&
        parent.symbol.trim() !== ''
      ) {
        return parent.symbol.trim() as Maybe<ResolversParentTypes['Token']['symbol']>
      }
      const merged = getMergedTokenFromParentAndContext(parent, graphQLContext)
      if (
        merged.symbol != null &&
        typeof merged.symbol === 'string' &&
        merged.symbol.trim() !== ''
      ) {
        return merged.symbol.trim() as Maybe<ResolversParentTypes['Token']['symbol']>
      }
      const chain = merged.chain ?? parent.chain ?? getTokenIdentity(parent)?.chain
      const address = merged.address ?? parent.address
      if (
        chain != null &&
        address != null &&
        typeof address === 'string' &&
        address.trim() !== ''
      ) {
        try {
          const resolvedChain =
            resolveGraphqlChainFromTokenFields(chain) ?? resolveContractChain(chain, 'Token.symbol')
          const chainId = Number(getChainId(resolvedChain))
          const tokenInfo = await getTokenInfo(address.trim(), chainId)
          if (
            tokenInfo?.symbol != null &&
            typeof tokenInfo.symbol === 'string' &&
            tokenInfo.symbol.trim() !== ''
          ) {
            return tokenInfo.symbol.trim() as Maybe<ResolversParentTypes['Token']['symbol']>
          }
        } catch {
          logResolver(graphQLContext, 'concise', 'Token.symbol', 'getTokenInfo fallback failed')
        }
      }
      logResolver(graphQLContext, 'concise', 'Token.symbol', 'missing')
      return undefined
    },

    /**
     * Resolve Token.standard field
     * 统一从父对象 + Context 取数据；支持 info 获取当前字段类型与查询参数。
     */
    standard: async (
      parent: ResolversParentTypes['Token'] & { _localData?: LocalTokenDataSource },
      _args: QueryTokenArgs,
      graphQLContext: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<Maybe<ResolversParentTypes['Token']['standard']>> => {
      getResolverFieldContext(info)
      const merged = getMergedTokenFromParentAndContext(parent, graphQLContext)
      const standardValue = merged.standard ? String(merged.standard).toUpperCase() : ''
      if (standardValue === 'NATIVE' || standardValue === TokenStandardEnum.Native) {
        return 'NATIVE' as ResolversParentTypes['Token']['standard']
      }
      const identity = getTokenIdentity(parent)
      const chain = identity?.chain ?? merged.chain ?? parent.chain
      const addressRaw = identity?.address ?? merged.address ?? parent.address
      const addressForLookup =
        typeof addressRaw === 'string' ? addressRaw.trim() : addressRaw ?? undefined
      const hasContractAddress = addressForLookup !== undefined && addressForLookup !== ''

      if (standardValue === 'ERC20' || standardValue === TokenStandardEnum.Erc20) {
        if (hasContractAddress) {
          return 'ERC20' as ResolversParentTypes['Token']['standard']
        }
        getLogger().warn('Token.standard', 'ERC20 parent missing address; re-resolving identity', {
          tokenId: parent.id,
          chain,
        })
      }
      return measurePerformance(
        'Token.standard',
        async () => {
          try {
            if (chain) {
              const resolvedChain =
                resolveGraphqlChainFromTokenFields(chain) ??
                resolveContractChain(chain, 'Token.standard')
              const chainId = getChainId(resolvedChain)
              if (chainId != null && isNativeByChainAndAddress(chainId, addressForLookup)) {
                return 'NATIVE' as ResolversParentTypes['Token']['standard']
              }
              const currency = currencyFromChainAndAddress(resolvedChain, addressForLookup)
              if (currency !== null && isNativeCurrency(currency)) {
                return 'NATIVE' as ResolversParentTypes['Token']['standard']
              }
            }

            if (!hasContractAddress) {
              return 'NATIVE' as ResolversParentTypes['Token']['standard']
            }
            return 'ERC20' as ResolversParentTypes['Token']['standard']
          } catch (error) {
            return handleResolverError('Token.standard', error, graphQLContext)
          }
        },
        graphQLContext,
      )
    },

    /**
     * Resolve Token.project field
     *
     * Schema Definition:
     *   type Token {
     *     project: TokenProject  // No arguments in schema
     *   }
     *
     * Note: Token project data (name, logo, description, etc.) is currency-agnostic.
     * Currency is used internally for TokenProject.tokens resolver sorting (defaults to USD).
     * Market data should be accessed via TokenProject.markets resolver with currencies parameter.
     */
    project: async (
      parent: ResolversParentTypes['Token'] & {
        project?: Maybe<ResolversParentTypes['TokenProject']>
      },
      _args: Record<string, never>,
      graphQLContext: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<Maybe<ResolversParentTypes['TokenProject']>> => {
      if (info) {
        const fieldCache = lookupCachedForResolvedField<ResolversParentTypes['TokenProject']>(
          info,
          graphQLContext.cacheDataSource,
          parent,
        )
        if (fieldCache.status === 'hit' && fieldCache.value != null) {
          return fieldCache.value
        }
        // 负缓存 null：仍走下方 logo 合成 / batch，不在此处提前 return
      }
      const fieldCtx = getResolverFieldContext(info)
      const validatedCurrency = CurrencyEnum.Usd

      const errorContext = createTokenResolverErrorContext('Token.project', {
        tokenId: parent.id || parent.address,
        resolvedChain: parent.chain as ResolversParentTypes['Token']['chain'],
        currency: validatedCurrency,
      })

      // Fast paths — bypass measurePerformance (production: parent / context / cache / minimal)
      if (parent.project !== null && parent.project !== undefined) {
        logResolver(graphQLContext, 'concise', 'Token.project', 'from parent')
        const embedded = parent.project as ResolversParentTypes['TokenProject']
        // Normalize legacy project ids ("1:0x…") before nested TokenProject.tokens cache keys run.
        // Keep the same object when id is already GraphQL Chain enum form.
        if (typeof embedded.id === 'string' && embedded.id.includes(':')) {
          const parts = embedded.id.split(':')
          const resolved = resolveGraphqlChainFromTokenFields(parts[0])
          if (resolved) {
            const normalizedId = `${resolved}:${parts.slice(1).join(':')}`
            if (normalizedId !== embedded.id) {
              return {
                ...embedded,
                id: normalizedId,
              } as Maybe<ResolversParentTypes['TokenProject']>
            }
          }
        }
        return embedded as Maybe<ResolversParentTypes['TokenProject']>
      }

      const identityHint = resolveProjectIdentityFromParent(parent)
      if (identityHint) {
        const { chain, address, baseProjectId } = identityHint
        const cacheKey = graphQLContext.cacheDataSource.CacheKeys.tokenProject({ chain, address })

        const cachedEarly =
          graphQLContext.cacheDataSource.getCached<ResolversParentTypes['TokenProject']>(cacheKey)
        if (cachedEarly) {
          logResolver(graphQLContext, 'concise', 'Token.project', 'cache HIT')
          return cachedEarly
        }

        const fromContext = buildTokenProjectFromLocalContext(
          parent as ResolversParentTypes['Token'] & { _localData?: LocalTokenDataSource },
          graphQLContext,
          chain,
          address,
          baseProjectId,
          cacheKey,
          errorContext,
        )
        if (fromContext) {
          return fromContext
        }

        if (
          fieldCtx.returnTypeName === 'TokenProject' &&
          hasOnlyLightweightProjectFields(fieldCtx.requestedChildFields) &&
          !needsFullProject(fieldCtx.requestedChildFields) &&
          fieldCtx.requestedChildFields.length > 0
        ) {
          const minimalProject = tryBuildMinimalTokenProjectFromContext(
            parent as ResolversParentTypes['Token'] & { _localData?: LocalTokenDataSource },
            graphQLContext,
            fieldCtx.requestedChildFields,
            baseProjectId,
            cacheKey,
          )
          if (minimalProject) {
            logResolver(
              graphQLContext,
              'concise',
              'Token.project',
              `minimal (${fieldCtx.requestedChildFields.join(',') || 'fields'})`,
            )
            return minimalProject
          }
        }
      }

      return measurePerformance(
        'Token.project',
        async () => {
          try {
            const identity = getTokenIdentity(parent)
            if (!identity) {
              logResolver(graphQLContext, 'concise', 'Token.project', 'missing required fields')
              return undefined
            }

            const chain = validateChain(identity.chain, 'chain')

            const address = await validateAndNormalizeAddress(
              identity.address,
              chain,
              graphQLContext,
              'Token.project',
            )

            if (!address) {
              logResolver(graphQLContext, 'debug', 'Token.project', 'Invalid address format', {
                ...errorContext,
                address: identity.address,
              })
              return undefined
            }

            const baseProjectId = `${chain}:${address}`
            const cacheKey = graphQLContext.cacheDataSource.CacheKeys.tokenProject({
              chain,
              address,
            })

            const cached =
              graphQLContext.cacheDataSource.getCached<ResolversParentTypes['TokenProject']>(
                cacheKey,
              )
            if (cached) {
              logResolver(graphQLContext, 'concise', 'Token.project', 'cache HIT')
              return cached
            }
            logResolver(graphQLContext, 'concise', 'Token.project', 'cache MISS')

            logResolver(
              graphQLContext,
              'debug',
              'TokenResolver.project: Fetching from batch service',
              'Fetching from batch service',
              { ...errorContext, address },
            )

            const merged = getMergedTokenFromParentAndContext(
              parent as ResolversParentTypes['Token'] & { _localData?: LocalTokenDataSource },
              graphQLContext,
            )
            const localTokenForMarket = getLocalTokenFromContext(parent, graphQLContext)
            const marketData = localTokenForMarket?.market as TokenMarketDataSource | undefined

            // Validate and convert totalValueLockedUSD (prevent NaN)
            const totalValueLockedValue = marketData?.totalValueLocked?.value
            const totalValueLockedUSD =
              totalValueLockedValue !== null && totalValueLockedValue !== undefined
                ? typeof totalValueLockedValue === 'number'
                  ? !isNaN(totalValueLockedValue) && isFinite(totalValueLockedValue)
                    ? String(totalValueLockedValue)
                    : undefined
                  : (() => {
                      const parsed = parseFloat(String(totalValueLockedValue))
                      return !isNaN(parsed) && isFinite(parsed) ? String(parsed) : undefined
                    })()
                : undefined

            // Validate and convert volumeUSD (prevent NaN)
            const volumeValue = marketData?.volume?.value
            const volumeUSD =
              volumeValue !== null && volumeValue !== undefined
                ? typeof volumeValue === 'number'
                  ? !isNaN(volumeValue) && isFinite(volumeValue)
                    ? String(volumeValue)
                    : undefined
                  : (() => {
                      const parsed = parseFloat(String(volumeValue))
                      return !isNaN(parsed) && isFinite(parsed) ? String(parsed) : undefined
                    })()
                : undefined

            // ✅ 请求内批量：合并同一次 GraphQL 请求中的 Token.project 查询
            const { loadTokenProjectForRequest } = await import(
              '../services/tokenProjectRequestLoader.js'
            )

            const tokenInput = {
              chain,
              address,
              id: parent.id ?? identity.id,
              symbol: merged.symbol ?? parent.symbol,
              name: merged.name ?? parent.name,
              totalValueLockedUSD,
              volumeUSD,
              parentProject: parent.project,
              localData: localTokenForMarket,
              currency: validatedCurrency,
            }

            const results = await loadTokenProjectForRequest(graphQLContext, tokenInput, {
              enableCache: true,
              cacheTTL: graphQLContext.cacheDataSource.CACHE_TTL.TOKEN_PROJECT,
              context: { ...graphQLContext } as Record<string, unknown>,
            })
            const batchResults = [results]

            if (batchResults.length === 0 || !batchResults[0]?.project) {
              const synthesized = synthesizeTokenProjectWithResolvedLogo({
                chain,
                address,
                baseProjectId,
                name: merged.name ?? parent.name,
                symbol: merged.symbol ?? parent.symbol,
                rawLogoUrl:
                  localTokenForMarket?.project?.logoUrl ?? localTokenForMarket?.project?.logo?.url,
              })
              if (synthesized) {
                logResolver(
                  graphQLContext,
                  'concise',
                  'Token.project',
                  'synthesized from logo pipeline',
                )
                const cacheTTL = graphQLContext.cacheDataSource.getTTLByKey(cacheKey)
                graphQLContext.cacheDataSource.setCached(cacheKey, synthesized, cacheTTL)
                return synthesized
              }

              logResolver(graphQLContext, 'concise', 'Token.project', 'batch: no data')
              // 负缓存：避免同一 token 反复走 batch（~3s），短期认为「无 project」
              const negativeTTL = graphQLContext.cacheDataSource.CACHE_TTL.SUBGRAPH_META
              graphQLContext.cacheDataSource.setCached(cacheKey, null, negativeTTL)
              return undefined
            }

            const batchResult = batchResults[0]
            return batchResult.project
          } catch (error) {
            if (error instanceof AddressValidator.ValidationError) {
              logErrorWithContext('Token.project', error, graphQLContext)
              return undefined
            }
            logErrorWithContext('Token.project', error, graphQLContext)
            return undefined
          }
        },
        graphQLContext,
      )
    },

    /**
     * Resolve Token.market field
     *
     * Schema Definition:
     *   type Token {
     *     market(currency: Currency): TokenMarket
     *   }
     *
     * Data Priority (ensures optimal performance):
     *   1. Parent object market (if already resolved/cached)
     *   2. Token Market cache (dedicated cache for market data)
     *   3. Parent _localData.market (from local data source)
     *   4. Service query (fetch from getTokenMarketData service)
     *
     * @param parent - Token parent object (may contain pre-resolved market or _localData)
     * @param args - Arguments (currency: Currency)
     * @param context - Apollo Server context
     * @param info - GraphQL resolve info (optional, used to check requested fields)
     * @returns TokenMarket object or undefined
     */
    market: async (
      parent: ResolversParentTypes['Token'] & {
        market?: Maybe<ResolversParentTypes['TokenMarket']>
      },
      args: TokenMarketArgs,
      graphQLContext: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<Maybe<ResolversParentTypes['TokenMarket']>> => {
      const fieldCtx = getResolverFieldContext(info)
      const { currency } = args
      const errorContext = createTokenResolverErrorContext(
        'Token.market',
        {
          tokenId: parent.id || parent.address,
          chain: parent.chain,
          currency: currency || CurrencyEnum.Usd,
        },
        graphQLContext,
      )

      if (parent.market !== null && parent.market !== undefined) {
        logResolver(graphQLContext, 'concise', 'Token.market', 'from parent')
        return parent.market
      }

      if (info) {
        const fieldCache = lookupCachedForResolvedField<Maybe<ResolversParentTypes['TokenMarket']>>(
          info,
          graphQLContext.cacheDataSource,
          parent,
        )
        if (fieldCache.status === 'hit' && fieldCache.value != null) {
          return fieldCache.value
        }
      }

      if (parent.chain && (parent.address || parent.id)) {
        try {
          const chainEarly = resolveContractChain(parent.chain, 'chain')
          const addressEarly = await validateAndNormalizeAddress(
            parent.address || parent.id,
            chainEarly,
            graphQLContext,
            'Token.market',
          )
          if (addressEarly) {
            const currencyEarly =
              currency === CurrencyEnum.Usd || currency === CurrencyEnum.Eth
                ? currency
                : CurrencyEnum.Usd
            const marketCacheKey = graphQLContext.cacheDataSource.CacheKeys.tokenMarket({
              chain: chainEarly,
              address: addressEarly,
              currency: currencyEarly,
            })
            const cachedMarketEarly =
              graphQLContext.cacheDataSource.getCached<ResolversParentTypes['TokenMarket']>(
                marketCacheKey,
              )
            if (cachedMarketEarly) {
              logResolver(graphQLContext, 'concise', 'Token.market', 'cache HIT')
              return { ...cachedMarketEarly, token: parent }
            }
          }
        } catch {
          // fall through to measurePerformance
        }
      }

      return measurePerformance(
        'Token.market',
        async () => {
          try {
            if (!parent.chain || (!parent.address && !parent.id)) {
              logResolver(graphQLContext, 'concise', 'Token.market', 'missing required fields')
              return undefined
            }

            const chain = resolveContractChain(parent.chain, 'chain')

            // ✅ 使用统一的地址验证函数，支持 Solana 和 EVM 链
            const address = await validateAndNormalizeAddress(
              parent.address || parent.id,
              chain,
              graphQLContext,
              'Token.market',
            )

            if (!address) {
              logResolver(graphQLContext, 'concise', 'Token.market', 'invalid address')
              return undefined
            }

            // ✅ 验证 currency 参数
            const validatedCurrency = (() => {
              if (!currency) {
                return CurrencyEnum.Usd
              }
              // 验证 currency 是否为有效值
              if (currency === CurrencyEnum.Usd || currency === CurrencyEnum.Eth) {
                return currency
              }
              // 无效的 currency，使用默认值并记录警告
              getLogger().warn(
                'TokenResolver.market: Invalid currency parameter, using default USD',
                {
                  ...errorContext,
                  providedCurrency: currency,
                },
              )
              return CurrencyEnum.Usd
            })()

            // ✅ 优先级 1: 从父对象中获取 market（如果已解析）
            // 根据 schema.ts:951 market(currency: Currency): TokenMarket (可选字段)
            // 如果 parent.market 存在且不是 null/undefined，说明已经通过其他方式解析过，直接返回
            // 注意：如果 currency 参数不同，可能需要重新查询，但这里先返回父对象的数据
            // 因为 market 数据通常不依赖于 currency（price 和 TVL 都是 USD 计价）
            if (parent.market !== null && parent.market !== undefined) {
              logResolver(graphQLContext, 'concise', 'Token.market', 'from parent')
              const localMarket = parent.market

              // Helper function to validate and clean Float values (for non-negative values like price, TVL, volume)
              // Accepts AmountDataSource (value: string | number) and converts to GraphQL Amount (value: number)
              // According to Amount type definition from graphql.ts, id is required
              const cleanFloatValue = (
                value: AmountDataSource | Maybe<ResolversParentTypes['Amount']> | null | undefined,
                fieldName: string,
              ): Maybe<ResolversParentTypes['Amount']> => {
                if (!value || typeof value !== 'object') {
                  return undefined
                }
                const numValue =
                  typeof value.value === 'number'
                    ? value.value
                    : parseFloat(String(value.value || 0))
                if (isNaN(numValue) || !isFinite(numValue) || numValue < 0) {
                  return undefined
                }
                return {
                  id: value.id || `${chain}:${address}:${fieldName}`,
                  value: numValue,
                  currency: (value.currency || CurrencyEnum.Usd) as Currency,
                  __typename: GraphQLTypename.Amount,
                }
              }

              // Helper function for values that can be negative (like pricePercentChange)
              // Converts AmountDataSource (value: string | number) to GraphQL Amount (value: number)
              const cleanFloatValueAllowNegative = (
                value: AmountDataSource | Maybe<ResolversParentTypes['Amount']> | null | undefined,
                fieldName: string,
              ): Maybe<ResolversParentTypes['Amount']> => {
                if (!value || typeof value !== 'object') {
                  return undefined
                }
                const numValue =
                  typeof value.value === 'number'
                    ? value.value
                    : parseFloat(String(value.value || 0))
                if (isNaN(numValue) || !isFinite(numValue)) {
                  return undefined
                }
                return {
                  id: value.id || `${chain}:${address}:${fieldName}`,
                  value: numValue,
                  currency: (value.currency || CurrencyEnum.Usd) as Currency,
                  __typename: GraphQLTypename.Amount,
                }
              }

              // Return market data from local source with validation
              // Note: marketCap, priceHigh52W, priceLow52W are not part of TokenMarket schema,
              // they're only in TokenProjectMarket
              // Upstream: Maybe<Amount> = Amount | undefined
              // localMarket fields are AmountDataSource (value: number | string), need to convert to GraphQL Amount (value: number)
              const cleanedPrice = cleanFloatValue(localMarket.price, 'price')
              const cleanedTVL = cleanFloatValue(localMarket.totalValueLocked, 'totalValueLocked')
              const cleanedVolume = cleanFloatValue(localMarket.volume, 'volume')
              const cleanedPricePercentChange = cleanFloatValueAllowNegative(
                localMarket.pricePercentChange,
                'pricePercentChange',
              )
              const cleanedFDV = cleanFloatValue(
                localMarket.fullyDilutedValuation,
                'fullyDilutedValuation',
              )

              // Map priceSource string to PriceSource enum if needed
              // According to TokenMarket type, priceSource is optional and can be PriceSource enum
              // Import PriceSource enum from graphql.ts
              const priceSource = localMarket.priceSource || undefined

              // Convert cleanedFDV to proper GraphQL Amount type
              // cleanedFDV is Maybe<Amount> (undefined when absent/invalid)
              const fdvAmount: Maybe<ResolversParentTypes['Amount']> = cleanedFDV
                ? (() => {
                    // cleanedFDV is already Maybe<Amount> from cleanFloatValue, but we need to ensure value is number
                    const fdvValue =
                      typeof cleanedFDV.value === 'number'
                        ? cleanedFDV.value
                        : typeof cleanedFDV.value === 'string'
                        ? parseFloat(cleanedFDV.value)
                        : parseFloat(String(cleanedFDV.value || 0))
                    // Ensure we return a proper GraphQL Amount with number value
                    return {
                      id: cleanedFDV.id || `fdv_${chain}:${address}`,
                      value: fdvValue, // Now guaranteed to be number
                      currency: (cleanedFDV.currency || CurrencyEnum.Usd) as Currency,
                      __typename: GraphQLTypename.Amount,
                    } as ResolversParentTypes['Amount']
                  })()
                : undefined

              // ✅ 从父对象获取的 market 数据已经是解析过的，直接返回
              // 不需要再次缓存，因为父对象本身可能已经缓存过
              return {
                id: localMarket.id || `${chain}:${address}:market`,
                token: parent,
                price: cleanedPrice || undefined,
                totalValueLocked: cleanedTVL || undefined,
                volume: cleanedVolume || undefined,
                pricePercentChange: cleanedPricePercentChange || undefined,
                fullyDilutedValuation: fdvAmount,
                priceSource: priceSource as ResolversParentTypes['TokenMarket']['priceSource'], // PriceSource enum type from graphql.ts
                __typename: GraphQLTypename.TokenMarket,
              } as Maybe<ResolversParentTypes['TokenMarket']>
            }

            // ✅ 优先级 2: 检查 Token Market 专用缓存（键与 resolveFieldCache 的 Token.market 策略一致：chain + address + currency）
            const cacheKey =
              info != null
                ? getResolvedFieldCacheKey(info, graphQLContext.cacheDataSource, parent)
                : null
            const resolvedCacheKey =
              cacheKey ??
              graphQLContext.cacheDataSource.CacheKeys.tokenMarket({
                chain,
                address,
                currency: validatedCurrency,
              })

            const cachedMarket =
              graphQLContext.cacheDataSource.getCached<Maybe<ResolversParentTypes['TokenMarket']>>(
                resolvedCacheKey,
              )

            // ✅ 使用 extractFieldsFromInfo 检查实际请求的字段
            // 如果 info 可用，只检查请求的字段；否则检查所有字段（向后兼容）
            let shouldUseCache = false
            if (cachedMarket) {
              if (info) {
                // 检查实际请求的字段
                const requestedFields: string[] = []
                const marketFields = [
                  'price',
                  'totalValueLocked',
                  'volume',
                  'pricePercentChange',
                  'fullyDilutedValuation',
                  'priceSource',
                ]

                for (const field of marketFields) {
                  if (hasRequestedField(info, ['market', field])) {
                    requestedFields.push(field)
                  }
                }

                // 如果请求了字段，检查缓存中是否有这些字段
                if (requestedFields.length > 0) {
                  shouldUseCache = requestedFields.every((field) => {
                    switch (field) {
                      case 'price':
                        return cachedMarket.price !== null && cachedMarket.price !== undefined
                      case 'totalValueLocked':
                        return (
                          cachedMarket.totalValueLocked !== null &&
                          cachedMarket.totalValueLocked !== undefined
                        )
                      case 'volume':
                        // volume 需要 duration 参数，可能不在基础缓存中
                        return true // 允许缺失，因为会由 TokenMarket.volume resolver 处理
                      case 'pricePercentChange':
                        // pricePercentChange 需要 duration 参数，可能不在基础缓存中
                        return true // 允许缺失，因为会由 TokenMarket.pricePercentChange resolver 处理
                      case 'fullyDilutedValuation':
                        return (
                          cachedMarket.fullyDilutedValuation !== null &&
                          cachedMarket.fullyDilutedValuation !== undefined
                        )
                      case 'priceSource':
                        return true // priceSource 是可选的
                      default:
                        return true
                    }
                  })
                } else {
                  // 如果没有请求任何字段，或者只请求了 market 本身，使用缓存
                  shouldUseCache = true
                }
              } else {
                // 如果没有 info，只要有部分字段就使用缓存（更宽松的条件）
                shouldUseCache = !!(
                  cachedMarket.price ||
                  cachedMarket.totalValueLocked ||
                  cachedMarket.fullyDilutedValuation
                )
              }
            }

            if (shouldUseCache && cachedMarket) {
              logResolver(graphQLContext, 'concise', 'Token.market', 'cache HIT')

              // ✅ 验证并清理缓存数据，确保没有 NaN/Infinity 值
              const validateAmount = (
                amount: AmountDataSource | Maybe<ResolversParentTypes['Amount']> | null | undefined,
              ): Maybe<ResolversParentTypes['Amount']> => {
                if (
                  !amount ||
                  typeof amount !== 'object' ||
                  !amount.value ||
                  typeof amount.value !== 'number' ||
                  isNaN(amount.value as number) ||
                  !isFinite(amount.value as number)
                ) {
                  return undefined
                }
                return {
                  id: amount.id || `${chain}:${address}:${amount.currency || currency}`,
                  value: amount.value as number,
                  currency: (amount.currency || currency) as Currency,
                  __typename: GraphQLTypename.Amount,
                } as ResolversParentTypes['Amount']
              }

              // 验证所有 Amount 字段
              const validatedPrice = validateAmount(
                cachedMarket.price as
                  | AmountDataSource
                  | Maybe<ResolversParentTypes['Amount']>
                  | null
                  | undefined,
              )
              const validatedTVL = validateAmount(
                cachedMarket.totalValueLocked as
                  | AmountDataSource
                  | Maybe<ResolversParentTypes['Amount']>
                  | null
                  | undefined,
              )
              const validatedVolume = validateAmount(
                cachedMarket.volume as
                  | AmountDataSource
                  | Maybe<ResolversParentTypes['Amount']>
                  | null
                  | undefined,
              )
              const validatedPricePercentChange = validateAmount(
                cachedMarket.pricePercentChange as
                  | AmountDataSource
                  | Maybe<ResolversParentTypes['Amount']>
                  | null
                  | undefined,
              )
              const validatedFDV = validateAmount(
                cachedMarket.fullyDilutedValuation as
                  | AmountDataSource
                  | Maybe<ResolversParentTypes['Amount']>
                  | null
                  | undefined,
              )

              // ✅ 检查是否有字段被过滤掉（返回 undefined，表示原始值无效）
              // 如果 validateAmount 返回 undefined，说明原始值包含 NaN/Infinity，需要更新缓存
              const hasInvalidValues =
                (validatedPrice === undefined &&
                  cachedMarket.price !== undefined &&
                  cachedMarket.price !== null) ||
                (validatedTVL === undefined &&
                  cachedMarket.totalValueLocked !== undefined &&
                  cachedMarket.totalValueLocked !== null) ||
                (validatedVolume === undefined &&
                  cachedMarket.volume !== undefined &&
                  cachedMarket.volume !== null) ||
                (validatedPricePercentChange === undefined &&
                  cachedMarket.pricePercentChange !== undefined &&
                  cachedMarket.pricePercentChange !== null) ||
                (validatedFDV === undefined &&
                  cachedMarket.fullyDilutedValuation !== undefined &&
                  cachedMarket.fullyDilutedValuation !== null)

              if (hasInvalidValues) {
                logResolver(
                  graphQLContext,
                  'debug',
                  'TokenResolver.market: cached market invalid values, updating cache',
                  'cached market invalid values, updating cache',
                  {
                    ...errorContext,
                    cacheKey: resolvedCacheKey,
                    filteredFields: {
                      price:
                        validatedPrice === undefined &&
                        cachedMarket.price !== undefined &&
                        cachedMarket.price !== null,
                      totalValueLocked:
                        validatedTVL === undefined &&
                        cachedMarket.totalValueLocked !== undefined &&
                        cachedMarket.totalValueLocked !== null,
                      volume:
                        validatedVolume === undefined &&
                        cachedMarket.volume !== undefined &&
                        cachedMarket.volume !== null,
                      pricePercentChange:
                        validatedPricePercentChange === undefined &&
                        cachedMarket.pricePercentChange !== undefined &&
                        cachedMarket.pricePercentChange !== null,
                      fullyDilutedValuation:
                        validatedFDV === undefined &&
                        cachedMarket.fullyDilutedValuation !== undefined &&
                        cachedMarket.fullyDilutedValuation !== null,
                    },
                  },
                )
                const validatedMarket: Maybe<ResolversParentTypes['TokenMarket']> = {
                  ...cachedMarket,
                  price: validatedPrice,
                  totalValueLocked: validatedTVL,
                  volume: validatedVolume,
                  pricePercentChange: validatedPricePercentChange,
                  fullyDilutedValuation: validatedFDV,
                }
                // 先清除无效缓存，否则 setCached 会因「existing valid」跳过写入
                graphQLContext.cacheDataSource.clearCacheKey?.(resolvedCacheKey)
                graphQLContext.cacheDataSource.setCached(
                  resolvedCacheKey,
                  validatedMarket as unknown as ResolversParentTypes['TokenMarket'],
                  graphQLContext.cacheDataSource.getTTLByKey(resolvedCacheKey),
                )
                return validatedMarket
              }

              return cachedMarket
            }

            logResolver(graphQLContext, 'concise', 'Token.market', 'cache MISS')

            const localToken = getLocalTokenFromContext(parent, graphQLContext)
            // Never apply another token's market.price (e.g. native/WETH) to this ERC20 — causes ETH-scale TDP charts.
            const localTokenAddressMatches =
              localToken?.address != null &&
              address != null &&
              String(localToken.address).toLowerCase() === String(address).toLowerCase()
            if (
              localTokenAddressMatches &&
              localToken?.market !== null &&
              localToken?.market !== undefined
            ) {
              logResolver(graphQLContext, 'concise', 'Token.market', 'from context')
              const localMarket = localToken.market as TokenMarketDataSource

              // Helper function to validate and clean Float values (for non-negative values like price, TVL, volume)
              // Accepts AmountDataSource (value: string | number) and converts to GraphQL Amount (value: number)
              // According to Amount type definition from graphql.ts, id is required
              const cleanFloatValue = (
                value: AmountDataSource | Maybe<ResolversParentTypes['Amount']> | null | undefined,
                fieldName: string,
              ): Maybe<ResolversParentTypes['Amount']> => {
                if (!value || typeof value !== 'object') {
                  return undefined
                }
                const numValue =
                  typeof value.value === 'number'
                    ? value.value
                    : parseFloat(String(value.value || 0))
                if (isNaN(numValue) || !isFinite(numValue) || numValue < 0) {
                  return undefined
                }
                return {
                  id: value.id || `${chain}:${address}:${fieldName}`,
                  value: numValue,
                  currency: (value.currency || CurrencyEnum.Usd) as Currency,
                  __typename: GraphQLTypename.Amount,
                }
              }

              // Helper function for values that can be negative (like pricePercentChange)
              // Converts AmountDataSource (value: string | number) to GraphQL Amount (value: number)
              const cleanFloatValueAllowNegative = (
                value: AmountDataSource | Maybe<ResolversParentTypes['Amount']> | null | undefined,
                fieldName: string,
              ): Maybe<ResolversParentTypes['Amount']> => {
                if (!value || typeof value !== 'object') {
                  return undefined
                }
                const numValue =
                  typeof value.value === 'number'
                    ? value.value
                    : parseFloat(String(value.value || 0))
                if (isNaN(numValue) || !isFinite(numValue)) {
                  return undefined
                }
                return {
                  id: value.id || `${chain}:${address}:${fieldName}`,
                  value: numValue,
                  currency: (value.currency || CurrencyEnum.Usd) as Currency,
                  __typename: GraphQLTypename.Amount,
                }
              }

              // Return market data from local source with validation
              // Note: marketCap, priceHigh52W, priceLow52W are not part of TokenMarket schema,
              // they're only in TokenProjectMarket
              // Upstream: Maybe<Amount> = Amount | undefined
              // localMarket fields are AmountDataSource (value: number | string), need to convert to GraphQL Amount (value: number)
              let cleanedPrice = cleanFloatValue(localMarket.price, 'price')
              // ✅ 稳定币价格合理性：若为已知稳定币且价格明显偏离 1，则修正为 1 并打日志（避免错用 ETH 等价格）
              if (cleanedPrice && AddressValidator.isStablecoin(address, chain)) {
                const p = cleanedPrice.value as number
                if (p < 0.9 || p > 1.1) {
                  logResolver(
                    graphQLContext,
                    'concise',
                    'Token.market',
                    'stablecoin price corrected',
                  )
                  getLogger().warn(
                    'TokenResolver.market: Stablecoin price out of range [0.9, 1.1], using 1.0',
                    {
                      ...errorContext,
                      chain,
                      address,
                      originalPrice: p,
                    },
                  )
                  cleanedPrice = {
                    ...cleanedPrice,
                    value: 1,
                    id: cleanedPrice.id || `${chain}:${address}:price`,
                  } as Maybe<ResolversParentTypes['Amount']>
                }
              }
              const cleanedTVL = cleanFloatValue(localMarket.totalValueLocked, 'totalValueLocked')
              const cleanedVolume = cleanFloatValue(localMarket.volume, 'volume')
              const cleanedPricePercentChange = cleanFloatValueAllowNegative(
                localMarket.pricePercentChange,
                'pricePercentChange',
              )
              // cleanFloatValue returns Maybe<Amount> (undefined when absent/invalid)
              const cleanedFDV = cleanFloatValue(
                localMarket.fullyDilutedValuation,
                'fullyDilutedValuation',
              )

              // Map priceSource string to PriceSource enum if needed
              // According to TokenMarket type, priceSource is optional and can be PriceSource enum
              // Import PriceSource enum from graphql.ts
              const priceSource = localMarket.priceSource || undefined

              // Convert cleanedFDV to proper GraphQL Amount type
              // cleanedFDV is Maybe<Amount> (undefined when absent/invalid)
              const fdvAmount: Maybe<ResolversParentTypes['Amount']> = cleanedFDV
                ? (() => {
                    // cleanedFDV is already Maybe<Amount> from cleanFloatValue, but we need to ensure value is number
                    const fdvValue =
                      typeof cleanedFDV.value === 'number'
                        ? cleanedFDV.value
                        : typeof cleanedFDV.value === 'string'
                        ? parseFloat(cleanedFDV.value)
                        : parseFloat(String(cleanedFDV.value || 0))
                    // Ensure we return a proper GraphQL Amount with number value
                    return {
                      id: cleanedFDV.id || `fdv_${chain}:${address}`,
                      value: fdvValue, // Now guaranteed to be number
                      currency: (cleanedFDV.currency || CurrencyEnum.Usd) as Currency,
                      __typename: GraphQLTypename.Amount,
                    } as ResolversParentTypes['Amount']
                  })()
                : undefined

              const marketResult = {
                id: localMarket.id || `${chain}:${address}:market`,
                token: parent,
                price: cleanedPrice || undefined,
                totalValueLocked: cleanedTVL || undefined,
                volume: cleanedVolume || undefined,
                pricePercentChange: cleanedPricePercentChange || undefined,
                fullyDilutedValuation: fdvAmount,
                priceSource: priceSource as ResolversParentTypes['TokenMarket']['priceSource'], // PriceSource enum type from graphql.ts
                __typename: GraphQLTypename.TokenMarket,
              } as Maybe<ResolversParentTypes['TokenMarket']>

              // ✅ 验证并缓存本地数据源的结果（确保没有 NaN/Infinity）
              if (marketResult) {
                const validatedMarketResult = validateAmountForCache(
                  marketResult,
                  resolvedCacheKey,
                  graphQLContext as GraphQLContext,
                )
                if (validatedMarketResult === null) {
                  getLogger().warn(
                    'TokenResolver.market: Local market data contains invalid values (NaN/Infinity), not caching',
                    {
                      ...errorContext,
                      cacheKey: resolvedCacheKey,
                      ...(graphQLContext?.graphQLContextData?.requestId
                        ? { requestId: graphQLContext.graphQLContextData.requestId }
                        : {}),
                      ...(graphQLContext?.graphQLContextData
                        ? {
                            ...(graphQLContext.graphQLContextData as unknown as Record<
                              string,
                              unknown
                            >),
                          }
                        : {}),
                    },
                  )
                  // Return market result without caching (still return it for this request)
                  return marketResult
                }
                const cacheTTL = graphQLContext.cacheDataSource.getTTLByKey(resolvedCacheKey)
                graphQLContext.cacheDataSource.setCached(
                  resolvedCacheKey,
                  validatedMarketResult,
                  cacheTTL,
                )
                return validatedMarketResult as Maybe<ResolversParentTypes['TokenMarket']>
              }

              return marketResult
            }

            const priceOnlyRequest =
              fieldCtx.returnTypeName === 'TokenMarket' &&
              isPriceOnlyMarketRequest(fieldCtx.requestedChildFields)
            logResolver(
              graphQLContext,
              'concise',
              'Token.market',
              priceOnlyRequest ? 'fetch (price only)' : 'fetch',
            )
            logResolver(
              graphQLContext,
              'debug',
              'TokenResolver.market: Fetching from service',
              'Fetching from service',
              {
                ...errorContext,
                address,
                priceOnlyRequest,
                requestedChildFields: fieldCtx.requestedChildFields,
              },
            )

            const marketData = await getTokenMarketData(chain, address, validatedCurrency)
            // fullyDilutedValuation 已由 getTokenMarketData 从本地返回；仅当缺失且非 priceOnly 时再单独拉取
            let fullyDilutedValuationData: Awaited<
              ReturnType<typeof getTokenFullyDilutedValuation>
            > | null = null
            if (
              !priceOnlyRequest &&
              (marketData.fullyDilutedValuation == null ||
                marketData.fullyDilutedValuation === undefined)
            ) {
              fullyDilutedValuationData = await getTokenFullyDilutedValuation(
                chain,
                address,
                validatedCurrency,
              ).catch(() => null)
            }

            // Helper function to validate and sanitize Amount objects (prevent NaN/Infinity)
            // Handles both AmountDataSource (value: string | number) and GraphQL Amount (value: number)
            const validateAmount = (
              amount: AmountDataSource | Maybe<ResolversParentTypes['Amount']> | null | undefined,
            ): Maybe<ResolversParentTypes['Amount']> | undefined => {
              if (!amount || typeof amount !== 'object') {
                return undefined
              }
              const rawValue = amount.value
              const value =
                typeof rawValue === 'number' ? rawValue : parseFloat(String(rawValue || 0))
              // Validate that value is a valid number (not NaN or Infinity)
              if (isNaN(value) || !isFinite(value)) {
                getLogger().warn(
                  'TokenResolver.market: Invalid Amount value (NaN/Infinity), filtering out',
                  {
                    ...errorContext,
                    amountId: amount.id,
                    originalValue: rawValue,
                  },
                )
                return undefined
              }
              return {
                id: amount.id || `${chain}:${address}:${amount.currency || validatedCurrency}`,
                value, // Now guaranteed to be a valid number
                currency: (amount.currency || validatedCurrency) as Currency,
                __typename: GraphQLTypename.Amount,
              } as ResolversParentTypes['Amount']
            }

            // Return a TokenMarket object with resolvers for nested fields
            // Note: priceHigh52W, priceLow52W, marketCap are not part of TokenMarket schema,
            // they're only available in TokenProjectMarket
            // Validate Amount objects before returning to ensure value is not NaN/Infinity
            // GraphQL schema requires Amount.value to be non-null and valid Float
            // Note: getTokenMarketData only returns price and totalValueLocked
            // volume and pricePercentChange require duration parameter, so they are resolved by their respective resolvers
            // fullyDilutedValuation can be prefetched here since it doesn't require additional parameters
            let validatedPrice = validateAmount(marketData.price)
            // ✅ 稳定币价格合理性：服务层返回的价格若明显偏离 1 则修正（避免 ETH 等价格错绑到 USDC）
            if (validatedPrice && AddressValidator.isStablecoin(address, chain)) {
              const p = validatedPrice.value as number
              if (p < 0.9 || p > 1.1) {
                logResolver(
                  graphQLContext,
                  'concise',
                  'Token.market',
                  'stablecoin price corrected (service)',
                )
                getLogger().warn(
                  'TokenResolver.market: Stablecoin price from service out of range [0.9, 1.1], using 1.0',
                  {
                    ...errorContext,
                    chain,
                    address,
                    originalPrice: p,
                  },
                )
                validatedPrice = {
                  ...validatedPrice,
                  value: 1,
                  id: validatedPrice.id || `${chain}:${address}:price`,
                } as Maybe<ResolversParentTypes['Amount']>
              }
            }
            const priceSource = marketData.priceSource

            const marketResult: Maybe<ResolversParentTypes['TokenMarket']> = priceOnlyRequest
              ? {
                  id: marketData.id || `${chain}:${address}:market`,
                  token: parent,
                  price: validatedPrice ?? undefined,
                  priceSource: (priceSource ??
                    undefined) as ResolversParentTypes['TokenMarket']['priceSource'],
                  totalValueLocked: undefined,
                  volume: undefined,
                  pricePercentChange: undefined,
                  fullyDilutedValuation:
                    marketData.fullyDilutedValuation != null
                      ? validateAmount(marketData.fullyDilutedValuation) ?? undefined
                      : undefined,
                  __typename: GraphQLTypename.TokenMarket,
                }
              : (() => {
                  const validatedTVL = validateAmount(marketData.totalValueLocked)
                  const validatedFDV =
                    validateAmount(marketData.fullyDilutedValuation) ??
                    (fullyDilutedValuationData
                      ? validateAmount(fullyDilutedValuationData)
                      : undefined)
                  return {
                    id: marketData.id,
                    token: parent,
                    price: validatedPrice,
                    totalValueLocked: validatedTVL,
                    volume: undefined,
                    pricePercentChange: undefined,
                    fullyDilutedValuation: validatedFDV,
                    priceSource,
                    __typename: GraphQLTypename.TokenMarket,
                  } as Maybe<ResolversParentTypes['TokenMarket']>
                })()

            // ✅ 验证并缓存服务获取的结果（确保没有 NaN/Infinity）
            if (marketResult) {
              const validatedMarketResult = validateAmountForCache(
                marketResult,
                resolvedCacheKey,
                graphQLContext as GraphQLContext,
              )
              if (validatedMarketResult === null) {
                getLogger().warn(
                  'TokenResolver.market: Service market data contains invalid values (NaN/Infinity), not caching',
                  {
                    ...errorContext,
                    cacheKey: resolvedCacheKey,
                    ...(graphQLContext?.graphQLContextData?.requestId
                      ? { requestId: graphQLContext.graphQLContextData.requestId }
                      : {}),
                    ...(graphQLContext?.graphQLContextData
                      ? {
                          ...(graphQLContext.graphQLContextData as unknown as Record<
                            string,
                            unknown
                          >),
                        }
                      : {}),
                  },
                )
                // Return market result without caching (still return it for this request)
                return marketResult
              }
              const cacheTTL = graphQLContext.cacheDataSource.getTTLByKey(resolvedCacheKey)
              graphQLContext.cacheDataSource.setCached(
                resolvedCacheKey,
                validatedMarketResult,
                cacheTTL,
              )
              return validatedMarketResult as Maybe<ResolversParentTypes['TokenMarket']>
            }

            return marketResult
          } catch (error) {
            if (error instanceof AddressValidator.ValidationError) {
              logErrorWithContext('Token.market', error, graphQLContext)
              return undefined
            }
            logErrorWithContext('Token.market', error, graphQLContext)
            return undefined
          }
        },
        graphQLContext,
      )
    },

    /**
     * Resolve Token.feeData field
     *
     * Schema Definition:
     *   type Token {
     *     feeData: FeeData  // Optional field, no arguments
     *   }
     *
     * Data Priority (ensures optimal performance):
     *   1. Parent object feeData (if already resolved/cached)
     *   2. context.tokenIndex 中查找 token 的 feeData (from local data source)
     *   3. FeeData cache (dedicated cache for fee data)
     *   4. Service query (fetch from data sources)
     *
     * @param parent - Token parent object (may contain pre-resolved feeData)
     * @param _args - Arguments (empty, schema defines feeData with no arguments)
     * @returns FeeData object or undefined
     */
    feeData: async (
      parent:
        | Maybe<
            ResolversParentTypes['Token'] & {
              feeData?: Maybe<ResolversParentTypes['FeeData']>
            }
          >
        | null
        | undefined,
      _args: Record<string, never>,
      graphQLContext: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<Maybe<ResolversParentTypes['FeeData']>> => {
      getResolverFieldContext(info)
      if (!parent) {
        return undefined
      }
      if (info) {
        const cached = getCachedForResolvedField<Maybe<ResolversParentTypes['FeeData']>>(
          info,
          graphQLContext.cacheDataSource,
          parent,
        )
        if (cached != null) {
          return cached
        }
      }

      if (parent.feeData !== null && parent.feeData !== undefined) {
        return (
          asValidatedGraphQLFeeData(parent.feeData) ??
          (parent.feeData as Maybe<ResolversParentTypes['FeeData']>)
        )
      }

      const localTokenForFeeData = getLocalTokenFromContext(parent, graphQLContext)
      if (hasMeaningfulLocalFeeData(localTokenForFeeData?.feeData)) {
        const localFeeData = localTokenForFeeData!.feeData!
        return {
          ...localFeeData,
          sellFeeBps: (localFeeData.sellFeeBps ?? undefined) as Maybe<
            ResolversParentTypes['FeeData']['sellFeeBps']
          >,
          buyFeeBps: (localFeeData.buyFeeBps ?? undefined) as Maybe<
            ResolversParentTypes['FeeData']['buyFeeBps']
          >,
          feeTakenOnTransfer: (localFeeData.feeTakenOnTransfer ?? undefined) as Maybe<
            ResolversParentTypes['FeeData']['feeTakenOnTransfer']
          >,
          externalTransferFailed: (localFeeData.externalTransferFailed ?? undefined) as Maybe<
            ResolversParentTypes['FeeData']['externalTransferFailed']
          >,
          sellReverted: (localFeeData.sellReverted ?? undefined) as Maybe<
            ResolversParentTypes['FeeData']['sellReverted']
          >,
        } as Maybe<ResolversParentTypes['FeeData']>
      }

      if (parent.chain && (parent.address || parent.id)) {
        try {
          const chainForCache = resolveContractChain(parent.chain, 'chain')
          const feeDataCacheKey = graphQLContext.cacheDataSource.CacheKeys.tokenFeeData({
            chain: chainForCache,
            address: parent.address || parent.id || '',
          })
          const cachedFeeDataEarly =
            graphQLContext.cacheDataSource.getCached<ResolversParentTypes['FeeData']>(
              feeDataCacheKey,
            )
          if (cachedFeeDataEarly) {
            return asValidatedGraphQLFeeData(cachedFeeDataEarly) ?? cachedFeeDataEarly
          }
        } catch {
          // fall through to full resolver path
        }
      }

      const context = createTokenResolverErrorContext('Token.feeData', {
        tokenId: parent.id || parent.address,
        chain: parent.chain,
      })

      return measurePerformance<Maybe<ResolversParentTypes['FeeData']>>(
        'Token.feeData',
        async () => {
          try {
            // ✅ 支持原生代币：使用 address 或 id 作为 fallback（与 Token.market 保持一致）
            if (!parent.chain || (!parent.address && !parent.id)) {
              logResolver(graphQLContext, 'concise', 'Token.feeData', 'missing fields')
              return undefined
            }

            // ✅ 优先级 1: 从父对象中获取 feeData（如果已解析）
            // 根据 schema.ts:952 feeData: FeeData (可选字段，类型为 FeeData | null | undefined)
            // 如果 parent.feeData 存在且不是 null/undefined，说明已经通过其他方式解析过，直接返回
            // 确保类型符合 schema 定义：type FeeData { sellFeeBps: String, buyFeeBps: String, ... }
            if (parent.feeData !== null && parent.feeData !== undefined) {
              logResolver(graphQLContext, 'debug', 'Token.feeData', 'from parent', context)
              // parent.feeData 已经是 ResolversParentTypes['FeeData'] 类型，直接返回
              // 根据 schema.ts:431-437，FeeData 的所有字段都是可选的（String/Boolean 而不是 String!/Boolean!）
              return parent.feeData as Maybe<ResolversParentTypes['FeeData']>
            }

            // ✅ 提前解析 chain/address，供 context 回写缓存与后续 cache/service 使用
            const chain = resolveContractChain(parent.chain, 'chain')
            const address = await validateAndNormalizeAddress(
              parent.address || parent.id,
              chain,
              graphQLContext,
              'Token.feeData',
            )
            if (!address) {
              logResolver(graphQLContext, 'concise', 'Token.feeData', 'invalid address')
              return undefined
            }

            // ✅ 优先级 2: 从 context.tokenIndex 中获取 feeData（从本地数据源）
            const localToken = getLocalTokenFromContext(parent, graphQLContext)
            if (hasMeaningfulLocalFeeData(localToken?.feeData)) {
              logResolver(
                graphQLContext,
                'debug',
                'Token.feeData',
                'from context.tokenIndex',
                context,
              )
              const localFeeData = localToken!.feeData!
              const projectResult = {
                ...localFeeData,
                sellFeeBps: (localFeeData.sellFeeBps ?? undefined) as Maybe<
                  ResolversParentTypes['FeeData']['sellFeeBps']
                >,
                buyFeeBps: (localFeeData.buyFeeBps ?? undefined) as Maybe<
                  ResolversParentTypes['FeeData']['buyFeeBps']
                >,
                feeTakenOnTransfer: (localFeeData.feeTakenOnTransfer ?? undefined) as Maybe<
                  ResolversParentTypes['FeeData']['feeTakenOnTransfer']
                >,
                externalTransferFailed: (localFeeData.externalTransferFailed ?? undefined) as Maybe<
                  ResolversParentTypes['FeeData']['externalTransferFailed']
                >,
                sellReverted: (localFeeData.sellReverted ?? undefined) as Maybe<
                  ResolversParentTypes['FeeData']['sellReverted']
                >,
              } as Maybe<ResolversParentTypes['FeeData']>
              // 回写缓存，使后续请求（含 FeeDataResolver 字段解析）能命中缓存，避免“找不到数据”
              try {
                const feeDataCacheKey = graphQLContext.cacheDataSource.CacheKeys.tokenFeeData({
                  chain,
                  address,
                })
                const cacheTTL = graphQLContext.cacheDataSource.getTTLByKey(feeDataCacheKey)
                graphQLContext.cacheDataSource.setCached(feeDataCacheKey, projectResult, cacheTTL)
              } catch {
                // 缓存写入失败不影响返回
              }
              return projectResult
            }

            // ✅ 优先级 3: 检查 FeeData 专用缓存
            try {
              const feeDataCacheKey = graphQLContext.cacheDataSource.CacheKeys.tokenFeeData({
                chain,
                address,
              })
              const cachedFeeData =
                graphQLContext.cacheDataSource.getCached<ResolversParentTypes['FeeData']>(
                  feeDataCacheKey,
                )

              if (cachedFeeData) {
                logResolver(graphQLContext, 'concise', 'Token.feeData', 'cache HIT')
                return cachedFeeData
              }
            } catch (error) {
              // 缓存查询失败不影响标准流程，继续查询服务
              logResolver(graphQLContext, 'debug', 'Token.feeData', 'cache query failed', {
                ...(context as unknown as Record<string, unknown>),
                error: error instanceof Error ? error.message : String(error),
              })
            }

            // ✅ 优先级 4: 从服务获取
            logResolver(graphQLContext, 'debug', 'Token.feeData', 'fetch from service', {
              ...context,
              address,
            })

            const feeData = await getTokenFeeData(chain, address)

            if (!feeData) {
              logResolver(graphQLContext, 'concise', 'Token.feeData', 'no data')
              return undefined
            }

            // ✅ 缓存结果
            try {
              const feeDataCacheKey = graphQLContext.cacheDataSource.CacheKeys.tokenFeeData({
                chain,
                address,
              })
              const cacheTTL = graphQLContext.cacheDataSource.getTTLByKey(feeDataCacheKey)

              const feeDataResult = {
                ...feeData,
                sellFeeBps: (feeData.sellFeeBps ?? undefined) as Maybe<
                  ResolversParentTypes['FeeData']['sellFeeBps']
                >,
                buyFeeBps: (feeData.buyFeeBps ?? undefined) as Maybe<
                  ResolversParentTypes['FeeData']['buyFeeBps']
                >,
                feeTakenOnTransfer: (feeData.feeTakenOnTransfer ?? undefined) as Maybe<
                  ResolversParentTypes['FeeData']['feeTakenOnTransfer']
                >,
                externalTransferFailed: (feeData.externalTransferFailed ?? undefined) as Maybe<
                  ResolversParentTypes['FeeData']['externalTransferFailed']
                >,
                sellReverted: (feeData.sellReverted ?? undefined) as Maybe<
                  ResolversParentTypes['FeeData']['sellReverted']
                >,
              } as Maybe<ResolversParentTypes['FeeData']>

              if (feeDataResult) {
                const validatedFeeDataResult = validateAmountForCache(
                  feeDataResult,
                  feeDataCacheKey,
                  graphQLContext as GraphQLContext,
                )
                if (validatedFeeDataResult === null) {
                  getLogger().warn(
                    'TokenResolver.feeData: Service fee data contains invalid values (NaN/Infinity), not caching',
                    {
                      ...(graphQLContext?.requestId ? { requestId: graphQLContext.requestId } : {}),
                      ...(graphQLContext ? { ...(graphQLContext as GraphQLContext) } : {}),
                      cacheKey: feeDataCacheKey,
                    },
                  )
                  return undefined
                }

                // Type guard: validatedFeeDataResult is not null and is an object
                if (
                  validatedFeeDataResult &&
                  typeof validatedFeeDataResult === 'object' &&
                  ('sellFeeBps' in validatedFeeDataResult || 'buyFeeBps' in validatedFeeDataResult)
                ) {
                  graphQLContext.cacheDataSource.setCached(
                    feeDataCacheKey,
                    validatedFeeDataResult,
                    cacheTTL,
                  )

                  // Log formatted fee values for better readability
                  const feeData = validatedFeeDataResult as ResolversParentTypes['FeeData']
                  const sellFeeFormatted = formatFeeBpsForDisplay(
                    feeData.sellFeeBps ?? undefined,
                    graphQLContext,
                    'sellFeeBps',
                  )
                  const buyFeeFormatted = formatFeeBpsForDisplay(
                    feeData.buyFeeBps ?? undefined,
                    graphQLContext,
                    'buyFeeBps',
                  )

                  logResolver(graphQLContext, 'debug', 'Token.feeData', 'cached', {
                    cacheKey: feeDataCacheKey,
                    sellFeeBps: feeData.sellFeeBps,
                    sellFeePercentage: sellFeeFormatted,
                    buyFeeBps: feeData.buyFeeBps,
                    buyFeePercentage: buyFeeFormatted,
                  })
                } else {
                  graphQLContext.cacheDataSource.setCached(
                    feeDataCacheKey,
                    validatedFeeDataResult,
                    cacheTTL,
                  )
                }

                return validatedFeeDataResult as Maybe<ResolversParentTypes['FeeData']>
              }
              return undefined
            } catch (error) {
              // 缓存失败不影响返回结果
              logResolver(graphQLContext, 'debug', 'Token.feeData', 'cache write failed', {
                error: error instanceof Error ? error.message : String(error),
              })
            }

            // Convert null to undefined for Maybe<T> type compatibility
            return {
              ...feeData,
              sellFeeBps: (feeData.sellFeeBps ?? undefined) as Maybe<
                ResolversParentTypes['FeeData']['sellFeeBps']
              >,
              buyFeeBps: (feeData.buyFeeBps ?? undefined) as Maybe<
                ResolversParentTypes['FeeData']['buyFeeBps']
              >,
              feeTakenOnTransfer: (feeData.feeTakenOnTransfer ?? undefined) as Maybe<
                ResolversParentTypes['FeeData']['feeTakenOnTransfer']
              >,
              externalTransferFailed: (feeData.externalTransferFailed ?? undefined) as Maybe<
                ResolversParentTypes['FeeData']['externalTransferFailed']
              >,
              sellReverted: (feeData.sellReverted ?? undefined) as Maybe<
                ResolversParentTypes['FeeData']['sellReverted']
              >,
            } as Maybe<ResolversParentTypes['FeeData']>
          } catch (error) {
            if (error instanceof AddressValidator.ValidationError) {
              logErrorWithContext('Token.feeData', error, graphQLContext)
              return undefined
            }
            logErrorWithContext('Token.feeData', error, graphQLContext)
            return undefined
          }
        },
        graphQLContext,
      )
    },

    /**
     * Resolve Token.protectionInfo field
     *
     * Schema Definition:
     *   type Token {
     *     protectionInfo: ProtectionInfo  // Optional field
     *   }
     *
     * Data Priority (ensures optimal performance):
     *   1. Parent object protectionInfo (if already resolved/cached)
     *   2. context.tokenIndex 中查找 token 的 protectionInfo (from local data source)
     *   3. ProtectionInfo cache (dedicated cache for protection data)
     *   4. Service query (fetch from data sources)
     *
     * @param parent - Token parent object (may contain pre-resolved protectionInfo)
     * @param args - Arguments (currency is validated but not used for protectionInfo determination)
     * @returns ProtectionInfo or undefined (official Maybe<T> = T | undefined; absent field → null in JSON)
     */
    protectionInfo: async (
      parent:
        | Maybe<
            ResolversParentTypes['Token'] & {
              protectionInfo?: Maybe<ResolversParentTypes['ProtectionInfo']>
            }
          >
        | null
        | undefined,
      args: { currency?: Currency },
      graphQLContext: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<Maybe<ResolversParentTypes['ProtectionInfo']>> => {
      getResolverFieldContext(info)
      const { currency } = args
      if (!parent) {
        return undefined
      }
      if (info) {
        const cached = getCachedForResolvedField<Maybe<ResolversParentTypes['ProtectionInfo']>>(
          info,
          graphQLContext.cacheDataSource,
          parent,
        )
        if (cached != null) {
          return cached
        }
      }

      if (parent.protectionInfo === null) {
        return undefined
      }

      if (parent.protectionInfo !== null && parent.protectionInfo !== undefined) {
        return parent.protectionInfo as Maybe<ResolversParentTypes['ProtectionInfo']>
      }

      const requestContracts = graphQLContext._tokenProjectsRequestContracts
      if (Array.isArray(requestContracts) && parent.chain && (parent.address || parent.id)) {
        try {
          const chainForScope = resolveContractChain(parent.chain, 'chain')
          const addressForScope = await validateAndNormalizeAddress(
            parent.address || parent.id,
            chainForScope,
            graphQLContext,
            'Token.protectionInfo',
          )
          if (
            addressForScope &&
            shouldResolveTokenProjectsNestedProtectionInfo(
              requestContracts,
              chainForScope,
              addressForScope,
            )
          ) {
            const localTokenScoped = getLocalTokenFromContext(parent, graphQLContext)
            const builtScoped = buildProtectionInfoFromLocalSources({
              chain: chainForScope,
              address: addressForScope,
              safetyLevel: parent.project?.safetyLevel,
              isSpam: parent.project?.isSpam,
              feeData: localTokenScoped?.feeData ?? undefined,
              localProtectionInfo: localTokenScoped?.protectionInfo ?? undefined,
            })
            if (builtScoped) {
              const protectionInfoScoped: ResolversParentTypes['ProtectionInfo'] = {
                ...builtScoped,
                result: (builtScoped.result ?? undefined) as Maybe<
                  ResolversParentTypes['ProtectionInfo']['result']
                >,
                attackTypes: (builtScoped.attackTypes ?? undefined) as Maybe<
                  ResolversParentTypes['ProtectionInfo']['attackTypes']
                >,
                blockaidFees: (builtScoped.blockaidFees ?? undefined) as Maybe<
                  ResolversParentTypes['ProtectionInfo']['blockaidFees']
                >,
              }
              const protectionCacheKeyScoped =
                graphQLContext.cacheDataSource.CacheKeys.tokenProtectionInfo({
                  chain: chainForScope,
                  address: addressForScope,
                })
              graphQLContext.cacheDataSource.setCached(
                protectionCacheKeyScoped,
                protectionInfoScoped,
                graphQLContext.cacheDataSource.getTTLByKey(protectionCacheKeyScoped),
              )
              return protectionInfoScoped
            }
          }
        } catch {
          // fall through to standard resolver path
        }
      }

      const localTokenForProtection = getLocalTokenFromContext(parent, graphQLContext)
      if (
        localTokenForProtection?.protectionInfo !== null &&
        localTokenForProtection?.protectionInfo !== undefined
      ) {
        const localProtectionInfo = localTokenForProtection.protectionInfo
        return {
          ...localProtectionInfo,
          result: (localProtectionInfo.result ?? undefined) as Maybe<
            ResolversParentTypes['ProtectionInfo']['result']
          >,
          attackTypes: (localProtectionInfo.attackTypes ?? undefined) as Maybe<
            ResolversParentTypes['ProtectionInfo']['attackTypes']
          >,
          blockaidFees: (localProtectionInfo.blockaidFees ?? undefined) as Maybe<
            ResolversParentTypes['ProtectionInfo']['blockaidFees']
          >,
        } as Maybe<ResolversParentTypes['ProtectionInfo']>
      }

      if (parent.chain && (parent.address || parent.id)) {
        try {
          const chainForCache = resolveContractChain(parent.chain, 'chain')
          const protectionCacheKey = graphQLContext.cacheDataSource.CacheKeys.tokenProtectionInfo({
            chain: chainForCache,
            address: parent.address || parent.id || '',
          })
          const cachedProtectionEarly =
            graphQLContext.cacheDataSource.getCached<ResolversParentTypes['ProtectionInfo']>(
              protectionCacheKey,
            )
          if (cachedProtectionEarly) {
            return cachedProtectionEarly
          }
        } catch {
          // fall through to full resolver path
        }
      }

      const context = createTokenResolverErrorContext('Token.protectionInfo', {
        tokenId: parent.id || parent.address,
        chain: parent.chain,
        currency: (currency || CurrencyEnum.Usd) as Currency,
      })

      return measurePerformance<Maybe<ResolversParentTypes['ProtectionInfo']>>(
        'Token.protectionInfo',
        async () => {
          try {
            // ✅ 支持原生代币：使用 address 或 id 作为 fallback（与 Token.market 保持一致）
            if (!parent.chain || (!parent.address && !parent.id)) {
              logResolver(graphQLContext, 'concise', 'Token.protectionInfo', 'missing fields')
              return undefined
            }

            // ✅ 优先级 1: 从父对象中获取 protectionInfo（如果已解析）
            // Official schema.graphql: protectionInfo: ProtectionInfo (nullable GraphQL field).
            // Official codegen Maybe<T> = T | undefined (packages/uniswap/codegen.ts maybeValue).
            // Resolvers return undefined for absent values; JSON response still serializes as null.
            if (parent.protectionInfo !== null && parent.protectionInfo !== undefined) {
              logResolver(graphQLContext, 'debug', 'Token.protectionInfo', 'from parent', context)
              return parent.protectionInfo as Maybe<ResolversParentTypes['ProtectionInfo']>
            }

            // ✅ 优先级 2: 从 context.tokenIndex 中获取 protectionInfo（从本地数据源）
            const localToken = getLocalTokenFromContext(parent, graphQLContext)
            if (localToken?.protectionInfo !== null && localToken?.protectionInfo !== undefined) {
              logResolver(
                graphQLContext,
                'debug',
                'Token.protectionInfo',
                'from context.tokenIndex',
                context,
              )
              const localProtectionInfo = localToken.protectionInfo
              // Convert null to undefined for Maybe<T> type compatibility
              return {
                ...localProtectionInfo,
                result: (localProtectionInfo.result ?? undefined) as Maybe<
                  ResolversParentTypes['ProtectionInfo']['result']
                >,
                attackTypes: (localProtectionInfo.attackTypes ?? undefined) as Maybe<
                  ResolversParentTypes['ProtectionInfo']['attackTypes']
                >,
                blockaidFees: (localProtectionInfo.blockaidFees ?? undefined) as Maybe<
                  ResolversParentTypes['ProtectionInfo']['blockaidFees']
                >,
              } as Maybe<ResolversParentTypes['ProtectionInfo']>
            }

            const chain = resolveContractChain(parent.chain, 'chain')

            // ✅ 使用统一的地址验证函数，支持 Solana 和 EVM 链
            // ✅ 支持原生代币：使用 address 或 id 作为 fallback（与 Token.market 保持一致）
            const address = await validateAndNormalizeAddress(
              parent.address || parent.id,
              chain,
              graphQLContext,
              'Token.protectionInfo',
            )

            if (!address) {
              logResolver(graphQLContext, 'concise', 'Token.protectionInfo', 'invalid address')
              return undefined
            }

            // ✅ 优先级 3: 检查 ProtectionInfo 专用缓存
            try {
              const protectionInfoCacheKey =
                graphQLContext.cacheDataSource.CacheKeys.tokenProtectionInfo({ chain, address })
              const cachedProtectionInfo =
                graphQLContext.cacheDataSource.getCached<ResolversParentTypes['ProtectionInfo']>(
                  protectionInfoCacheKey,
                )

              if (cachedProtectionInfo) {
                logResolver(graphQLContext, 'concise', 'Token.protectionInfo', 'cache HIT')
                return cachedProtectionInfo
              }
            } catch (error) {
              // 缓存查询失败不影响标准流程，继续查询服务
              logResolver(graphQLContext, 'debug', 'Token.protectionInfo', 'cache query failed', {
                error: error instanceof Error ? error.message : String(error),
              })
            }

            // ✅ 优先级 4: 从服务获取
            logResolver(graphQLContext, 'debug', 'Token.protectionInfo', 'fetch from service', {
              ...context,
              address,
            })

            const protectionData = await getTokenProtectionInfo(chain, address, {
              symbol: parent.symbol,
              name: parent.name,
              totalValueLockedUSD: (() => {
                const tvlValue = parent.market?.totalValueLocked?.value
                if (tvlValue == null) {
                  return undefined
                }
                if (typeof tvlValue === 'number' && !isNaN(tvlValue) && isFinite(tvlValue)) {
                  return String(tvlValue)
                }
                if (typeof tvlValue === 'string') {
                  const parsed = parseFloat(tvlValue)
                  if (!isNaN(parsed) && isFinite(parsed)) {
                    return String(parsed)
                  }
                }
                return undefined
              })(),
              volumeUSD: (() => {
                const volValue = parent.market?.volume?.value
                if (volValue == null) {
                  return undefined
                }
                if (typeof volValue === 'number' && !isNaN(volValue) && isFinite(volValue)) {
                  return String(volValue)
                }
                if (typeof volValue === 'string') {
                  const parsed = parseFloat(volValue)
                  if (!isNaN(parsed) && isFinite(parsed)) {
                    return String(parsed)
                  }
                }
                return undefined
              })(),
            })

            if (!protectionData) {
              logResolver(graphQLContext, 'concise', 'Token.protectionInfo', 'no data')
              return undefined
            }

            // Convert protectionData to match schema type
            const protectionInfo: ResolversParentTypes['ProtectionInfo'] = {
              ...protectionData,
              result: (protectionData.result ?? undefined) as Maybe<
                ResolversParentTypes['ProtectionInfo']['result']
              >,
              attackTypes: (protectionData.attackTypes ?? undefined) as Maybe<
                ResolversParentTypes['ProtectionInfo']['attackTypes']
              >,
              blockaidFees: (protectionData.blockaidFees ?? undefined) as Maybe<
                ResolversParentTypes['ProtectionInfo']['blockaidFees']
              >,
            }

            return protectionInfo
          } catch (error) {
            if (error instanceof AddressValidator.ValidationError) {
              logErrorWithContext('Token.protectionInfo', error, graphQLContext)
              return undefined
            }
            logErrorWithContext('Token.protectionInfo', error, graphQLContext)
            return undefined
          }
        },
        graphQLContext,
      )
    },

    /**
     * Resolve Token.v3Transactions field
     *
     * Schema Definition:
     *   type Token {
     *     v3Transactions(first: Int!, timestampCursor: Int): [PoolTransaction]
     *   }
     *
     * Data Priority (ensures optimal performance):
     *   1. Parent object v3Transactions (if already resolved/cached with matching args)
     *   2. Token V3 Transactions cache (dedicated cache for token transactions)
     *   3. Service query (fetch from getTokenTransactions service)
     *
     * @param parent - Token parent object (may contain pre-resolved v3Transactions)
     * @param args - Arguments (first: Int!, timestampCursor: Int)
     * @returns Array of PoolTransaction objects or undefined
     */
    v3Transactions: async (
      parent: ResolversParentTypes['Token'] & { v3Transactions?: PoolTransactionType[] },
      args: TokenV3TransactionsArgs,
      graphQLContext: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<Maybe<PoolTransactionType[]>> => {
      getResolverFieldContext(info)
      const { first, timestampCursor, orderBy, asc, after } = args

      return measurePerformance(
        'Token.v3Transactions',
        async () => {
          try {
            if (!parent.chain || (!parent.address && !parent.id)) {
              logResolver(graphQLContext, 'concise', 'Token.v3Transactions', 'missing fields')
              return undefined
            }

            const chain = resolveContractChain(parent.chain, 'chain')

            // ✅ 使用统一的地址验证函数，支持 Solana 和 EVM 链
            const address = await validateAndNormalizeAddress(
              parent.address || parent.id,
              chain,
              graphQLContext,
              'Token.v3Transactions',
            )

            if (!address) {
              logResolver(graphQLContext, 'concise', 'Token.v3Transactions', 'invalid address')
              return undefined
            }

            // ✅ Solana 不支持 V3 transactions（Uniswap V3 仅支持 EVM 链）
            if (isSolanaChain(chain)) {
              logResolver(graphQLContext, 'concise', 'Token.v3Transactions', 'Solana no V3')
              return undefined
            }

            const validatedFirst = AddressValidator.validatePagination(first, 1000, 'first')
            const validatedTimestampCursor =
              timestampCursor !== undefined
                ? AddressValidator.validateTimestamp(timestampCursor, 'timestampCursor')
                : undefined
            const validatedOrderBy = orderBy ?? PoolTransactionSortableField.Timestamp
            const validatedAsc = asc ?? false

            // ✅ 优先级 1: 从父对象中获取 v3Transactions（如果已解析且参数匹配）
            // 注意：由于 transactions 依赖于 first 和 timestampCursor 参数，父对象中的
            // v3Transactions 可能不匹配当前查询参数，所以这里不直接使用父对象数据
            // 但保留此检查以备将来优化（例如，如果父对象包含完整的交易历史）

            // ✅ 优先级 2: 检查 Token V3 Transactions 专用缓存
            try {
              const cacheKey = graphQLContext.cacheDataSource.CacheKeys.tokenV3Transactions({
                chain,
                address,
                first: validatedFirst,
                timestampCursor: validatedTimestampCursor,
                orderBy: validatedOrderBy,
                asc: validatedAsc,
                after,
              })
              const cached =
                graphQLContext.cacheDataSource.getCached<PoolTransactionType[]>(cacheKey)

              if (cached) {
                logResolver(graphQLContext, 'concise', 'Token.v3Transactions', 'cache HIT')
                return cached
              }
            } catch (error) {
              // 缓存查询失败不影响标准流程，继续查询服务
              logResolver(graphQLContext, 'debug', 'Token.v3Transactions', 'cache query failed', {
                error: error instanceof Error ? error.message : String(error),
              })
            }

            // ✅ 优先级 3: 从服务获取
            logResolver(graphQLContext, 'debug', 'Token.v3Transactions', 'fetch from service', {
              address,
              first: validatedFirst,
              timestampCursor: validatedTimestampCursor,
              orderBy: validatedOrderBy,
              asc: validatedAsc,
              after,
            })

            const transactions = await getTokenTransactions(
              chain,
              address,
              ProtocolVersionEnum.V3,
              {
                first: validatedFirst,
                timestampCursor: validatedTimestampCursor,
                orderBy: validatedOrderBy,
                asc: validatedAsc,
                after,
              },
              getChainApolloClientOptionsFromContext(graphQLContext),
            )

            logResolver(graphQLContext, 'debug', 'Token.v3Transactions', 'fetched', {
              returned: transactions.length,
            })

            // Convert transactions to match GraphQL PoolTransaction type (guard against missing token0/token1)
            const result = transactions.map((tx) => ({
              ...tx,
              token0: {
                ...(tx.token0 || {}),
                decimals: tx.token0?.decimals ?? undefined,
              },
              token1: {
                ...(tx.token1 || {}),
                decimals: tx.token1?.decimals ?? undefined,
              },
            })) as PoolTransactionType[]

            // ✅ 缓存结果
            try {
              const cacheKey = graphQLContext.cacheDataSource.CacheKeys.tokenV3Transactions({
                chain,
                address,
                first: validatedFirst,
                timestampCursor: validatedTimestampCursor,
                orderBy: validatedOrderBy,
                asc: validatedAsc,
                after,
              })
              const cacheTTL = graphQLContext.cacheDataSource.getTTLByKey(cacheKey)

              graphQLContext.cacheDataSource.setCached(cacheKey, result, cacheTTL)
              logResolver(graphQLContext, 'debug', 'Token.v3Transactions', 'cached', {
                transactionCount: result.length,
              })
            } catch (error) {
              // 缓存失败不影响返回结果
              logResolver(graphQLContext, 'debug', 'Token.v3Transactions', 'cache write failed', {
                error: error instanceof Error ? error.message : String(error),
              })
            }

            return result
          } catch (error) {
            if (error instanceof AddressValidator.ValidationError) {
              logErrorWithContext('Token.v3Transactions', error, graphQLContext)
              return undefined
            }
            logErrorWithContext('Token.v3Transactions', error, graphQLContext)
            return undefined
          }
        },
        graphQLContext,
      )
    },

    /**
     * Resolve Token.v2Transactions field
     *
     * Schema Definition:
     *   type Token {
     *     v2Transactions(first: Int!, timestampCursor: Int): [PoolTransaction]
     *   }
     *
     * Data Priority (ensures optimal performance):
     *   1. Parent object v2Transactions (if already resolved/cached with matching args)
     *   2. Token V2 Transactions cache (dedicated cache for token transactions)
     *   3. Service query (fetch from getTokenTransactions service)
     *
     * Note: V2 queries require fetching pairs first, then transactions for each pair
     *
     * @param parent - Token parent object (may contain pre-resolved v2Transactions)
     * @param args - Arguments (first: Int!, timestampCursor: Int)
     * @returns Array of PoolTransaction objects or undefined
     */
    v2Transactions: async (
      parent: ResolversParentTypes['Token'] & { v2Transactions?: PoolTransactionType[] },
      args: TokenV2TransactionsArgs,
      graphQLContext: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<Maybe<PoolTransactionType[]>> => {
      getResolverFieldContext(info)
      const { first, timestampCursor, orderBy, asc, after } = args

      return measurePerformance(
        'Token.v2Transactions',
        async () => {
          try {
            if (!parent.chain || (!parent.address && !parent.id)) {
              logResolver(graphQLContext, 'concise', 'Token.v2Transactions', 'missing fields')
              return undefined
            }

            const chain = resolveContractChain(parent.chain, 'chain')

            // ✅ 使用统一的地址验证函数，支持 Solana 和 EVM 链
            const address = await validateAndNormalizeAddress(
              parent.address || parent.id,
              chain,
              graphQLContext,
              'Token.v2Transactions',
            )

            if (!address) {
              logResolver(graphQLContext, 'concise', 'Token.v2Transactions', 'invalid address')
              return undefined
            }

            // ✅ Solana 不支持 V2 transactions（Uniswap V2 仅支持 EVM 链）
            if (isSolanaChain(chain)) {
              logResolver(graphQLContext, 'concise', 'Token.v2Transactions', 'Solana no V2')
              return undefined
            }

            const validatedFirst = AddressValidator.validatePagination(first, 1000, 'first')
            const validatedTimestampCursor =
              timestampCursor !== undefined
                ? AddressValidator.validateTimestamp(timestampCursor, 'timestampCursor')
                : undefined
            const validatedOrderBy = orderBy ?? PoolTransactionSortableField.Timestamp
            const validatedAsc = asc ?? false

            // ✅ 优先级 1: 从父对象中获取 v2Transactions（如果已解析且参数匹配）
            // 注意：由于 transactions 依赖于 first 和 timestampCursor 参数，父对象中的
            // v2Transactions 可能不匹配当前查询参数，所以这里不直接使用父对象数据
            // 但保留此检查以备将来优化（例如，如果父对象包含完整的交易历史）

            // ✅ 优先级 2: 检查 Token V2 Transactions 专用缓存
            try {
              const cacheKey = graphQLContext.cacheDataSource.CacheKeys.tokenV2Transactions({
                chain,
                address,
                first: validatedFirst,
                timestampCursor: validatedTimestampCursor,
                orderBy: validatedOrderBy,
                asc: validatedAsc,
                after,
              })
              const cached =
                graphQLContext.cacheDataSource.getCached<PoolTransactionType[]>(cacheKey)

              if (cached) {
                logResolver(graphQLContext, 'concise', 'Token.v2Transactions', 'cache HIT')
                return cached
              }
            } catch (error) {
              // 缓存查询失败不影响标准流程，继续查询服务
              logResolver(graphQLContext, 'debug', 'Token.v2Transactions', 'cache query failed', {
                error: error instanceof Error ? error.message : String(error),
              })
            }

            // ✅ 优先级 3: 从服务获取
            logResolver(graphQLContext, 'debug', 'Token.v2Transactions', 'fetch from service', {
              address,
              first: validatedFirst,
              timestampCursor: validatedTimestampCursor,
              orderBy: validatedOrderBy,
              asc: validatedAsc,
              after,
            })

            const transactions = await getTokenTransactions(
              chain,
              address,
              ProtocolVersionEnum.V2,
              {
                first: validatedFirst,
                timestampCursor: validatedTimestampCursor,
                orderBy: validatedOrderBy,
                asc: validatedAsc,
                after,
              },
              getChainApolloClientOptionsFromContext(graphQLContext),
            )

            logResolver(graphQLContext, 'debug', 'Token.v2Transactions', 'fetched', {
              returned: transactions.length,
            })

            // Convert transactions to match GraphQL PoolTransaction type (guard against missing token0/token1)
            const result = transactions.map((tx) => ({
              ...tx,
              token0: {
                ...(tx.token0 || {}),
                decimals: tx.token0?.decimals ?? undefined,
              },
              token1: {
                ...(tx.token1 || {}),
                decimals: tx.token1?.decimals ?? undefined,
              },
            })) as PoolTransactionType[]

            // ✅ 缓存结果
            try {
              const cacheKey = graphQLContext.cacheDataSource.CacheKeys.tokenV2Transactions({
                chain,
                address,
                first: validatedFirst,
                timestampCursor: validatedTimestampCursor,
                orderBy: validatedOrderBy,
                asc: validatedAsc,
                after,
              })
              const cacheTTL = graphQLContext.cacheDataSource.getTTLByKey(cacheKey)

              graphQLContext.cacheDataSource.setCached(cacheKey, result, cacheTTL)
              logResolver(graphQLContext, 'debug', 'Token.v2Transactions', 'cached', {
                transactionCount: result.length,
              })
            } catch (error) {
              // 缓存失败不影响返回结果
              logResolver(graphQLContext, 'debug', 'Token.v2Transactions', 'cache write failed', {
                error: error instanceof Error ? error.message : String(error),
              })
            }

            return result
          } catch (error) {
            if (error instanceof AddressValidator.ValidationError) {
              logErrorWithContext('Token.v2Transactions', error, graphQLContext)
              return undefined
            }
            logErrorWithContext('Token.v2Transactions', error, graphQLContext)
            return undefined
          }
        },
        graphQLContext,
      )
    },

    /**
     * Resolve Token.v4Transactions field
     *
     * Schema Definition:
     *   type Token {
     *     v4Transactions(first: Int!, timestampCursor: Int): [PoolTransaction]
     *   }
     *
     * Data Priority (ensures optimal performance):
     *   1. Parent object v4Transactions (if already resolved/cached with matching args)
     *   2. Token V4 Transactions cache (dedicated cache for token transactions)
     *   3. Service query (fetch from getTokenTransactions service)
     *
     * @param parent - Token parent object (may contain pre-resolved v4Transactions)
     * @param args - Arguments (first: Int!, timestampCursor: Int)
     * @returns Array of PoolTransaction objects or undefined
     */
    v4Transactions: async (
      parent: ResolversParentTypes['Token'] & { v4Transactions?: PoolTransactionType[] },
      args: TokenV4TransactionsArgs,
      graphQLContext: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<Maybe<PoolTransactionType[]>> => {
      getResolverFieldContext(info)
      const { first, timestampCursor, orderBy, asc, after } = args

      return measurePerformance(
        'Token.v4Transactions',
        async () => {
          try {
            if (!parent.chain || (!parent.address && !parent.id)) {
              logResolver(graphQLContext, 'concise', 'Token.v4Transactions', 'missing fields')
              return undefined
            }

            const chain = resolveContractChain(parent.chain, 'chain')

            // ✅ 使用统一的地址验证函数，支持 Solana 和 EVM 链
            const address = await validateAndNormalizeAddress(
              parent.address || parent.id,
              chain,
              graphQLContext,
              'Token.v4Transactions',
            )

            if (!address) {
              logResolver(graphQLContext, 'concise', 'Token.v4Transactions', 'invalid address')
              return undefined
            }

            // ✅ Solana 不支持 V4 transactions（Uniswap V4 仅支持 EVM 链）
            if (isSolanaChain(chain)) {
              logResolver(graphQLContext, 'concise', 'Token.v4Transactions', 'Solana no V4')
              return undefined
            }

            const validatedFirst = AddressValidator.validatePagination(first, 1000, 'first')
            const validatedTimestampCursor =
              timestampCursor !== undefined
                ? AddressValidator.validateTimestamp(timestampCursor, 'timestampCursor')
                : undefined
            const validatedOrderBy = orderBy ?? PoolTransactionSortableField.Timestamp
            const validatedAsc = asc ?? false

            // ✅ 优先级 1: 从父对象中获取 v4Transactions（如果已解析且参数匹配）
            // 注意：由于 transactions 依赖于 first 和 timestampCursor 参数，父对象中的
            // v4Transactions 可能不匹配当前查询参数，所以这里不直接使用父对象数据
            // 但保留此检查以备将来优化（例如，如果父对象包含完整的交易历史）

            // ✅ 优先级 2: 检查 Token V4 Transactions 专用缓存
            try {
              const cacheKey = graphQLContext.cacheDataSource.CacheKeys.tokenV4Transactions({
                chain,
                address,
                first: validatedFirst,
                timestampCursor: validatedTimestampCursor,
                orderBy: validatedOrderBy,
                asc: validatedAsc,
                after,
              })
              const cached =
                graphQLContext.cacheDataSource.getCached<PoolTransactionType[]>(cacheKey)

              if (cached) {
                logResolver(graphQLContext, 'concise', 'Token.v4Transactions', 'cache HIT')
                return cached
              }
            } catch (error) {
              // 缓存查询失败不影响标准流程，继续查询服务
              logResolver(graphQLContext, 'debug', 'Token.v4Transactions', 'cache query failed', {
                error: error instanceof Error ? error.message : String(error),
              })
            }

            // ✅ 优先级 3: 从服务获取
            logResolver(graphQLContext, 'debug', 'Token.v4Transactions', 'fetch from service', {
              address,
              first: validatedFirst,
              timestampCursor: validatedTimestampCursor,
              orderBy: validatedOrderBy,
              asc: validatedAsc,
              after,
            })

            const transactions = await getTokenTransactions(
              chain,
              address,
              ProtocolVersionEnum.V4,
              {
                first: validatedFirst,
                timestampCursor: validatedTimestampCursor,
                orderBy: validatedOrderBy,
                asc: validatedAsc,
                after,
              },
              getChainApolloClientOptionsFromContext(graphQLContext),
            )

            logResolver(graphQLContext, 'debug', 'Token.v4Transactions', 'fetched', {
              returned: transactions.length,
            })

            // Convert transactions to match GraphQL PoolTransaction type (guard against missing token0/token1)
            const result = transactions.map((tx) => ({
              ...tx,
              token0: {
                ...(tx.token0 || {}),
                decimals: tx.token0?.decimals ?? undefined,
              },
              token1: {
                ...(tx.token1 || {}),
                decimals: tx.token1?.decimals ?? undefined,
              },
            })) as PoolTransactionType[]

            // ✅ 缓存结果
            try {
              const cacheKey = graphQLContext.cacheDataSource.CacheKeys.tokenV4Transactions({
                chain,
                address,
                first: validatedFirst,
                timestampCursor: validatedTimestampCursor,
                orderBy: validatedOrderBy,
                asc: validatedAsc,
                after,
              })
              const cacheTTL = graphQLContext.cacheDataSource.getTTLByKey(cacheKey)
              graphQLContext.cacheDataSource.setCached(cacheKey, result, cacheTTL)
              logResolver(graphQLContext, 'debug', 'Token.v4Transactions', 'cached', {
                transactionCount: result.length,
              })
            } catch (error) {
              logResolver(graphQLContext, 'debug', 'Token.v4Transactions', 'cache write failed', {
                error: error instanceof Error ? error.message : String(error),
              })
            }

            return result
          } catch (error) {
            if (error instanceof AddressValidator.ValidationError) {
              logErrorWithContext('Token.v4Transactions', error, graphQLContext)
              return undefined
            }
            logErrorWithContext('Token.v4Transactions', error, graphQLContext)
            return undefined
          }
        },
        graphQLContext,
      )
    },
  },

  TokenProject: {
    /**
     * Resolve TokenProject.id field
     * Format: "tokenProject:{projectId}" or use existing id
     */
    id: (
      parent: Maybe<ResolversParentTypes['TokenProject']>,
      _args: Record<string, never>,
      graphQLContext: GraphQLContext,
    ) => {
      if (!parent) {
        return undefined
      }
      // If id already exists, normalize legacy "1:ADDRESS" → "ETHEREUM:ADDRESS"
      if (parent.id !== null && parent.id !== undefined) {
        const raw = String(parent.id)
        if (raw.includes(':')) {
          const parts = raw.split(':')
          const resolved = resolveGraphqlChainFromTokenFields(parts[0])
          if (resolved) {
            return `${resolved}:${parts.slice(1).join(':')}`
          }
        }
        return parent.id
      }
      // ✅ 从 GraphQLContext 获取 projectId
      const projectInfo = getProjectInfoFromContext(parent, graphQLContext)
      if (projectInfo?.projectId) {
        return projectInfo.projectId
      }
      return 'tokenProject:unknown'
    },

    /**
     * Resolve TokenProject.logo field (convert to Image type)
     *
     * @param currency - Currency parameter (validated and used for logging/caching consistency)
     *                   Logo data is currency-agnostic, but currency is validated and included in logs/cache keys
     */
    logo: async (
      parent: Maybe<ResolversParentTypes['TokenProject']> | null | undefined,
      args: { currency?: Currency },
      graphQLContext: GraphQLContext,
    ): Promise<
      Maybe<(ResolversParentTypes['TokenProject']['logo'] & { url: string }) | undefined>
    > => {
      const { currency } = args
      if (!parent) {
        return undefined
      }

      // ✅ 验证和规范化 currency 参数
      const validatedCurrency = (() => {
        if (!currency) {
          return CurrencyEnum.Usd
        }
        // 验证 currency 是否为有效值
        if (currency === CurrencyEnum.Usd || currency === CurrencyEnum.Eth) {
          return currency
        }
        // 无效的 currency，使用默认值并记录警告
        getLogger().warn('TokenProject.logo: Invalid currency parameter, using default USD', {
          tokenId: parent.id || '',
          providedCurrency: currency,
        })
        return CurrencyEnum.Usd
      })()

      const errorContext = createTokenResolverErrorContext(
        'TokenProject.logo',
        {
          tokenId: parent.id || '',
          currency: validatedCurrency,
        },
        graphQLContext,
      )

      if (parent.logo && typeof parent.logo === 'object') {
        const parentLogo = parent.logo
        if ('url' in parentLogo || 'id' in parentLogo) {
          const logoUrl =
            'url' in parentLogo && typeof parentLogo.url === 'string' ? parentLogo.url : undefined
          if (logoUrl) {
            logResolver(graphQLContext, 'debug', 'TokenProject.logo', 'from parent', {
              ...errorContext,
              logoUrl,
            })
            return parentLogo as ResolversParentTypes['Image'] as ResolversParentTypes['TokenProject']['logo'] & {
              url: string
            }
          }
        }
      }

      logResolver(graphQLContext, 'concise', 'TokenProject.logo', 'no valid logo')
      return undefined
    },

    /**
     * Resolve TokenProject.logoUrl field (deprecated, use logo instead)
     */
    logoUrl: async (
      parent: Maybe<ResolversParentTypes['TokenProject']> | null | undefined,
      _args: { currency?: Currency },
      graphQLContext: GraphQLContext,
    ): Promise<Maybe<string>> => {
      if (!parent) {
        return undefined
      }

      return measurePerformance<Maybe<string>>(
        'TokenProject.logoUrl',
        async () => {
          try {
            if (
              parent.logo?.url !== null &&
              parent.logo?.url !== undefined &&
              parent.logo?.url !== ''
            ) {
              return cleanUrl(parent.logo.url) || ''
            }
            return undefined
          } catch (error) {
            return handleResolverError('TokenProject.logoUrl', error, graphQLContext)
          }
        },
        graphQLContext,
      )
    },

    /**
     * Resolve TokenProject.spamCode field
     * Convert to Int as expected by GraphQL schema
     *
     * @param currency - Currency parameter (validated and used for logging/caching consistency)
     *                   Spam code is currency-agnostic, but currency is validated and included in logs/cache keys
     */
    spamCode: async (
      parent:
        | Maybe<
            ResolversParentTypes['TokenProject'] & {
              resolvedChain?: ResolversParentTypes['Token']['chain']
              spamCode?: number | null
            }
          >
        | null
        | undefined,
      _args: { currency?: Currency },
      graphQLContext: GraphQLContext,
    ): Promise<Maybe<number>> => {
      if (!parent) {
        return undefined
      }

      return measurePerformance<Maybe<number>>(
        'TokenProject.spamCode',
        async () => {
          try {
            const code = parent.spamCode
            if (code === null || code === undefined) {
              return undefined
            }
            // Convert string to number if needed
            const numCode = typeof code === 'string' ? parseInt(code, 10) : Number(code)
            return isNaN(numCode) ? undefined : numCode
          } catch (error) {
            return handleResolverError('TokenProject.spamCode', error, graphQLContext)
          }
        },
        graphQLContext,
      )
    },

    /**
     * Resolve TokenProject.descriptionTranslations field
     * Returns description translations for different locales
     *
     * Schema Definition:
     *   type TokenProject {
     *     descriptionTranslations: DescriptionTranslations
     *   }
     *
     *   type DescriptionTranslations {
     *     id: ID!
     *     descriptionZhHans: String
     *     descriptionZhHant: String
     *     descriptionNlNl: String
     *     descriptionEnUs: String
     *     descriptionFrFr: String
     *     descriptionHiIn: String
     *     descriptionIdId: String
     *     descriptionJaJp: String
     *     descriptionMsMy: String
     *     descriptionPtPt: String
     *     descriptionRuRu: String
     *     descriptionEsEs: String
     *     descriptionEs419: String
     *     descriptionEsUs: String
     *     descriptionThTh: String
     *     descriptionTrTr: String
     *     descriptionUkUa: String
     *     descriptionUrPk: String
     *     descriptionViVn: String
     *   }
     *
     * Data Priority (ensures optimal performance):
     *   1. Parent object descriptionTranslations (if already resolved/cached)
     *   2. TokenProject cache (extract descriptionTranslations from cached TokenProject)
     *   3. Service query (fetch from data sources)
     *
     * @param parent - TokenProject parent object (may contain pre-resolved descriptionTranslations)
     * @param args - Arguments (currently unused, but kept for compatibility)
     * @param context - Apollo Server context
     * @returns DescriptionTranslations object or undefined
     */
    descriptionTranslations: async (
      parent: Maybe<ResolversParentTypes['TokenProject']> | null | undefined,
      _args: Record<string, never>, // ✅ Schema 中没有参数: descriptionTranslations: DescriptionTranslations
      graphQLContext: GraphQLContext,
    ): Promise<Maybe<ResolversParentTypes['DescriptionTranslations']>> => {
      if (!parent) {
        return undefined
      }

      return measurePerformance<Maybe<ResolversParentTypes['DescriptionTranslations']>>(
        'TokenProject.descriptionTranslations',
        async () => {
          try {
            // ✅ 优先级 1: 从父对象中获取 descriptionTranslations 数据
            // 如果父对象已经包含 descriptionTranslations 数据（例如从缓存中获取的 TokenProject），直接使用
            if (
              parent.descriptionTranslations &&
              typeof parent.descriptionTranslations === 'object'
            ) {
              logResolver(
                graphQLContext,
                'debug',
                'TokenProject.descriptionTranslations',
                'from parent',
                { hasId: !!parent.descriptionTranslations.id },
              )
              return parent.descriptionTranslations as ResolversParentTypes['DescriptionTranslations']
            }

            // ✅ 优先级 2: 从缓存中获取 TokenProject，提取 descriptionTranslations
            try {
              const cacheKey = graphQLContext.cacheDataSource.CacheKeys.tokenProject({
                projectId: parent.id || '',
              })
              const cachedProject =
                graphQLContext.cacheDataSource.getCached<ResolversParentTypes['TokenProject']>(
                  cacheKey,
                )
              if (cachedProject?.descriptionTranslations) {
                logResolver(
                  graphQLContext,
                  'concise',
                  'TokenProject.descriptionTranslations',
                  'cache HIT',
                )
                return cachedProject.descriptionTranslations
              }
            } catch (error) {
              logResolver(
                graphQLContext,
                'debug',
                'TokenProject.descriptionTranslations',
                'cache query failed',
                {
                  error: error instanceof Error ? error.message : String(error),
                },
              )
            }

            logResolver(
              graphQLContext,
              'concise',
              'TokenProject.descriptionTranslations',
              'no data',
            )
            return undefined
          } catch (error) {
            logErrorWithContext('TokenProject.descriptionTranslations', error, graphQLContext)
            return undefined
          }
        },
        graphQLContext,
      )
    },

    /**
     * Resolve TokenProject.tokens field
     * Schema: type TokenProject { id: ID!, tokens: [Token!]!, ... }
     * Schema: type Token implements IContract { id: ID!, chain: Chain!, address: String, ... }
     * 按 schema 从父对象获取；缓存键按 CacheKeyBuilder（与 graphql.queries 一致）用 parent.id 构建。
     */
    tokens: async (
      parent: Maybe<ResolversParentTypes['TokenProject']> | null | undefined,
      _args: Record<string, never>,
      graphQLContext: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<ResolversParentTypes['TokenProject']['tokens']> => {
      if (info) {
        const cached = getCachedForResolvedField<ResolversParentTypes['TokenProject']['tokens']>(
          info,
          graphQLContext.cacheDataSource,
          parent,
        )
        if (cached != null) {
          return cached
        }
        if (shouldShortCircuitQueryField(info)) {
          return []
        }
      }
      const parentProject = parent as ResolversParentTypes['TokenProject'] | null | undefined
      if (!parentProject?.id) {
        logResolver(graphQLContext, 'concise', 'TokenProject.tokens', 'no parent or id')
        return []
      }
      const errorContext = createTokenResolverErrorContext(
        'TokenProject.tokens',
        { projectId: parentProject.id },
        graphQLContext,
      )

      const projectId = parentProject.id
      const requestCache = graphQLContext._tokenProjectTokensByProjectId
      if (requestCache?.has(projectId)) {
        logResolver(graphQLContext, 'concise', 'TokenProject.tokens', 'request-scoped cache HIT')
        return requestCache.get(projectId) as ResolversParentTypes['TokenProject']['tokens']
      }

      const storeInRequestCacheAndReturn = (
        value: ResolversParentTypes['TokenProject']['tokens'],
      ) => {
        if (!graphQLContext._tokenProjectTokensByProjectId) {
          graphQLContext._tokenProjectTokensByProjectId = new Map()
        }
        graphQLContext._tokenProjectTokensByProjectId.set(projectId, value ?? [])
        return value
      }

      const { tryResolveTokenProjectTokensFastPath, resolveTokenProjectTokens } = await import(
        '../services/tokenProjectTokensService.js'
      )
      const fastTokens = await tryResolveTokenProjectTokensFastPath({
        projectId,
        parentProject,
        sortCurrency: parentProject.markets?.[0]?.currency as Currency | undefined,
        context: errorContext,
      })
      if (fastTokens !== null) {
        return storeInRequestCacheAndReturn(fastTokens)
      }

      return measurePerformance<ResolversParentTypes['TokenProject']['tokens']>(
        'TokenProject.tokens',
        async () => {
          if (!graphQLContext._tokenProjectTokensInflight) {
            graphQLContext._tokenProjectTokensInflight = new Map()
          }

          const tokens = await resolveTokenProjectTokens({
            projectId,
            parentProject,
            sortCurrency: parentProject.markets?.[0]?.currency as Currency | undefined,
            context: errorContext,
            requestInflight: graphQLContext._tokenProjectTokensInflight as Map<
              string,
              Promise<ResolversParentTypes['TokenProject']['tokens']>
            >,
          })
          return storeInRequestCacheAndReturn(tokens)
        },
        graphQLContext,
      )
        .then((result) => {
          // Ensure result is always an array (defensive check)
          if (!result || !Array.isArray(result)) {
            getLogger().warn('TokenProject.tokens: measurePerformance returned invalid result', {
              ...errorContext,
              resultType: typeof result,
              isArray: Array.isArray(result),
            })
            return [] as ResolversParentTypes['TokenProject']['tokens']
          }
          return result
        })
        .catch((err: unknown) => {
          // GraphQLError 必须继续抛出，否则客户端看不到 errors[]（仍 HTTP 200）
          if (isGraphQLErrorLike(err)) {
            throw err
          }
          // 其他错误由 measurePerformance 的 catch 统一记录（含 error/stack），此处仅返回 [] 满足 schema
          return [] as ResolversParentTypes['TokenProject']['tokens']
        })
    },

    /**
     * Resolve TokenProject.markets field
     *
     * Schema Definition:
     *   type TokenProject {
     *     markets(currencies: [Currency!]!): [TokenProjectMarket]
     *   }
     *
     * Data Priority (ensures optimal performance):
     *   1. Parent object markets (if already resolved/cached with matching currencies)
     *   2. TokenProject Markets cache (dedicated cache for markets data)
     *   3. Service query (fetch from token market services)
     *
     * Note: markets is an array that depends on currencies parameter, so cache key must include currencies.
     * Each market is created per token and per currency combination.
     *
     * @param parent - TokenProject parent object (may contain pre-resolved markets)
     * @param args - Arguments (currencies: [Currency!]!)
     * @returns Array of TokenProjectMarket objects
     */
    markets: async (
      parent: Maybe<ResolversParentTypes['TokenProject']> | null | undefined,
      args: TokenProjectMarketsArgs,
      graphQLContext: GraphQLContext,
    ): Promise<Maybe<ResolversParentTypes['TokenProjectMarket'][]>> => {
      // ✅ Schema: markets(currencies: [Currency!]!): [TokenProjectMarket]
      // currencies 是必需的 [Currency!]!，GraphQL 会自动验证非空和非空元素
      // Schema 定义 (schema.ts:1015): markets(currencies: [Currency!]!): [TokenProjectMarket]
      const { currencies } = args

      // ✅ 验证 currencies 参数
      // Schema 要求: [Currency!]! - 非空数组，每个元素都是非空的 Currency
      // GraphQL 会自动验证非空，但我们需要验证每个 currency 是否为有效的 Currency 枚举值
      if (!currencies || !Array.isArray(currencies) || currencies.length === 0) {
        throw new Error(
          'TokenProject.markets: currencies is required and must be a non-empty array',
        )
      }

      // ✅ 验证每个 currency 是否为有效的 Currency 枚举值
      // Currency 枚举定义 (schema.ts:117-144): ARS, AUD, BRL, CAD, CNY, COP, ETH, EUR, GBP, HKD, IDR, INR, JPY, KRW, MATIC, MXN, NGN, NZD, PKR, RUB, SGD, THB, TRY, UAH, USD, VND
      // 过滤掉无效值，保留有效的 Currency 枚举值
      const validatedCurrencies = currencies.filter((c): c is Currency => {
        if (!c || typeof c !== 'string') {
          return false
        }
        // 检查是否为有效的 Currency 枚举值
        return Object.values(CurrencyEnum).includes(c as Currency)
      })

      // ✅ 如果过滤后为空数组，抛出错误（因为 Schema 要求非空数组）
      if (validatedCurrencies.length === 0) {
        throw new Error(
          'TokenProject.markets: currencies must contain at least one valid Currency enum value',
        )
      }

      // ✅ 去重 currencies（确保每个 currency 只出现一次）
      const uniqueCurrencies = Array.from(new Set(validatedCurrencies))

      const projectId = parent?.id || 'unknown'

      return measurePerformance(
        'TokenProject.markets',
        async () => {
          const { createAmountSafe } = await import('../services/tokenMarketService.js')
          try {
            // ✅ 优先级 1: 从父对象中获取 markets（如果已解析且 currencies 匹配）
            //
            // 要求验证：
            // 1. markets 是数组，依赖于 currencies 参数 ✅
            // 2. 父对象中的 markets 需要验证 currencies 匹配 ✅
            //
            // 注意：由于 markets 依赖于 currencies 参数，父对象中的 markets 可能不匹配当前查询参数
            // 但我们可以检查是否有匹配的 markets
            if (parent?.markets && Array.isArray(parent?.markets) && parent?.markets?.length > 0) {
              // ✅ 验证父对象中的 markets 是否包含请求的所有 currencies
              // 提取父对象中所有唯一的 currencies
              const parentCurrencies = new Set(
                parent?.markets
                  .map((m) => m?.currency)
                  .filter(
                    (c): c is Currency =>
                      c !== null &&
                      c !== undefined &&
                      typeof c === 'string' &&
                      Object.values(CurrencyEnum).includes(c as Currency),
                  ),
              )
              const requestedCurrencies = new Set(uniqueCurrencies)

              // ✅ 检查父对象是否包含所有请求的 currencies
              const hasAllCurrencies = uniqueCurrencies.every((c) => parentCurrencies.has(c))

              if (hasAllCurrencies) {
                // ✅ 过滤出匹配的 markets（只返回请求的 currencies 对应的 markets）
                const matchingMarkets = parent.markets.filter(
                  (m): m is ResolversParentTypes['TokenProjectMarket'] =>
                    m !== null && m !== undefined && requestedCurrencies.has(m.currency),
                )

                if (matchingMarkets.length > 0) {
                  logResolver(graphQLContext, 'debug', 'TokenProject.markets', 'from parent', {
                    marketsCount: matchingMarkets.length,
                  })
                  return matchingMarkets as ResolversParentTypes['TokenProjectMarket'][]
                }
              } else {
                logResolver(
                  graphQLContext,
                  'debug',
                  'TokenProject.markets',
                  'parent markets do not match currencies',
                  { parentMarketsCount: parent.markets.length },
                )
              }
            }

            if (!parent) {
              logResolver(
                graphQLContext,
                'concise',
                'TokenProject.markets',
                'no project ID or address',
              )
              return [] as ResolversParentTypes['TokenProjectMarket'][]
            }

            // ✅ 优先级 2: 检查 TokenProject Markets 专用缓存
            //
            // 要求验证：
            // 2. 缓存键必须包含排序后的 currencies 列表，确保一致性 ✅
            //
            // 注意：markets 缓存键需要包含 currencies 参数
            // 由于 markets 是动态生成的（基于 tokens），缓存策略可能不如单个 market 有效
            // 但我们可以缓存整个 markets 数组
            try {
              const { getCached } = await import('../utils/graphQLcache.js')
              const { CacheKeys } = await import('../utils/CacheKeyBuilder.js')

              // ✅ 使用统一的缓存键构建方法，与 token.graphql markets(currencies: [USD]) / resolveFieldCache 一致
              // Schema: markets(currencies: [Currency!]!): [TokenProjectMarket]
              // 排序确保无论 currencies 参数的顺序如何，缓存键都一致
              const cacheKey = CacheKeys.tokenProjectMarkets({
                projectId,
                currencies: uniqueCurrencies,
              })

              const cachedMarkets =
                getCached<ResolversParentTypes['TokenProjectMarket'][]>(cacheKey)
              if (cachedMarkets && Array.isArray(cachedMarkets) && cachedMarkets.length > 0) {
                logResolver(graphQLContext, 'concise', 'TokenProject.markets', 'cache HIT')
                return cachedMarkets
              }
            } catch (error) {
              logResolver(graphQLContext, 'debug', 'TokenProject.markets', 'cache query failed', {
                error: error instanceof Error ? error.message : String(error),
              })
            }

            // ✅ 优先级 3: 从服务获取（原有逻辑）
            // TokenProjectMarketParent includes optional resolver-only `token` (not in schema).
            const markets: TokenProjectMarketParent[] = []

            type TokenProjectTokenEntry = ResolversParentTypes['TokenProject']['tokens'][number]
            let tokenQueries: TokenProjectMarketTokenQuery[] = []

            // PDP / token detail: CHAIN:ADDRESS project ids only need one market row — skip multi-chain expansion.
            const parsedProject = parseProjectId(projectId)
            if (parsedProject && !parsedProject.isSimpleProjectId && parsedProject.address) {
              let scopedChain: Chain | null = null
              if (parsedProject.chain) {
                try {
                  scopedChain = validateChain(parsedProject.chain, 'chain')
                } catch {
                  const chainIdNum = parseInt(parsedProject.chainStr || '', 10)
                  if (!Number.isNaN(chainIdNum)) {
                    scopedChain = getChainFromChainId(chainIdNum) ?? null
                  }
                }
              }
              if (scopedChain) {
                const address = parsedProject.address.toLowerCase()
                const parentToken = parent.tokens?.find(
                  (t) =>
                    t &&
                    t.chain === scopedChain &&
                    (t.address?.toLowerCase() === address ||
                      t.id?.toLowerCase().endsWith(`:${address}`)),
                )
                const tokenStub = (parentToken ?? {
                  id: `${scopedChain}:${address}`,
                  chain: scopedChain,
                  address,
                }) as TokenProjectTokenEntry
                tokenQueries = [{ token: tokenStub, chain: scopedChain, address }]
                logResolver(
                  graphQLContext,
                  'debug',
                  'TokenProject.markets',
                  'single-token fast path',
                  {
                    projectId,
                    chain: scopedChain,
                    address,
                  },
                )
              }
            }

            appendTokenProjectMarketQueriesFromParentTokens(
              parent,
              tokenQueries,
              graphQLContext.cacheDataSource?.chain,
            )

            if (tokenQueries.length === 0 && parsedProject?.isSimpleProjectId) {
              const { getTokensByProjectId } = await import('../services/localDataService.js')
              const indexed = getTokensByProjectId(projectId)
              const requestChain = graphQLContext.cacheDataSource?.chain
              for (const entry of indexed) {
                if (requestChain && entry.chain !== requestChain) {
                  continue
                }
                tokenQueries.push({
                  token: {
                    id: `${entry.chain}:${entry.address}`,
                    chain: entry.chain,
                    address: entry.address,
                  } as TokenProjectTokenEntry,
                  chain: entry.chain,
                  address: entry.address,
                })
              }
              if (tokenQueries.length > 0) {
                logResolver(
                  graphQLContext,
                  'debug',
                  'TokenProject.markets',
                  'from projectId index (simple id)',
                  {
                    projectId,
                    count: tokenQueries.length,
                    scopedChain: requestChain,
                  },
                )
              }
            }

            if (tokenQueries.length > 1) {
              const requestChain = graphQLContext.cacheDataSource?.chain
              if (requestChain) {
                const scoped = tokenQueries.filter((q) => q.chain === requestChain)
                if (scoped.length > 0 && scoped.length < tokenQueries.length) {
                  tokenQueries = scoped
                  logResolver(
                    graphQLContext,
                    'debug',
                    'TokenProject.markets',
                    'scoped to request chain',
                    {
                      projectId,
                      requestChain,
                      count: scoped.length,
                    },
                  )
                }
              }
            }

            if (tokenQueries.length > 0 && parsedProject?.isSimpleProjectId) {
              logResolver(graphQLContext, 'debug', 'TokenProject.markets', 'from parent.tokens', {
                projectId,
                count: tokenQueries.length,
              })
            }

            if (tokenQueries.length === 0) {
              const tokens = await TokenResolvers.TokenProject.tokens(
                parent,
                {},
                graphQLContext,
                undefined,
              )
              if (!tokens || tokens.length === 0) {
                logResolver(
                  graphQLContext,
                  'concise',
                  'TokenProject.markets',
                  'no tokens for project',
                )
                return [] as ResolversParentTypes['TokenProjectMarket'][]
              }

              for (const token of tokens) {
                if (!token || !token.id || !token.chain) {
                  continue
                }
                const tokenAddress = token.address || token.id.split(':')[1]
                if (!tokenAddress) {
                  continue
                }
                tokenQueries.push({
                  token,
                  chain: token.chain as Chain,
                  address: tokenAddress,
                })
              }
            }

            if (tokenQueries.length === 0) {
              logResolver(graphQLContext, 'concise', 'TokenProject.markets', 'no valid tokens')
              return []
            }

            const { getLocalTokenForLookup } = await import('../services/localDataService.js')
            for (const query of tokenQueries) {
              if (query.localToken === undefined) {
                query.localToken = getLocalTokenForLookup(query.chain, query.address)
              }
            }

            // Local-first: build markets from materialized local token fields (PDP hot path).
            let builtAllFromLocal = tokenQueries.every(({ localToken }) => {
              const market = localToken?.market as TokenMarketDataSource | undefined
              return uniqueCurrencies.every(() => market?.price?.value != null)
            })

            if (builtAllFromLocal) {
              for (const { token, localToken, chain, address } of tokenQueries) {
                for (const currency of uniqueCurrencies) {
                  const market = localToken?.market as TokenMarketDataSource | undefined
                  const priceVal = market?.price?.value
                  if (priceVal == null) {
                    continue
                  }
                  const materializedPct = extractMaterializedPricePercentChange(
                    localToken,
                    HistoryDurationEnum.Day,
                  )
                  const highVal = market?.priceHigh52W?.value
                  const lowVal = market?.priceLow52W?.value
                  const marketToken = toTokenProjectMarketToken(token, chain, address)
                  markets.push(
                    buildTokenProjectMarketParent({
                      id: `${marketToken.id}:market:${currency}`,
                      tokenProject: parent,
                      token: marketToken,
                      currency,
                      price: createAmountSafe(
                        priceVal as number | string | null | undefined,
                        amountCurrencyOr(currency, market?.price?.currency),
                        `${marketToken.id}:price:${currency}`,
                      ),
                      marketCap: market?.marketCap
                        ? createAmountSafe(
                            market.marketCap.value as number | string | null | undefined,
                            amountCurrencyOr(currency, market.marketCap.currency),
                            `${marketToken.id}:marketCap:${currency}`,
                          )
                        : undefined,
                      fullyDilutedValuation: market?.fullyDilutedValuation
                        ? createAmountSafe(
                            market.fullyDilutedValuation.value as
                              | number
                              | string
                              | null
                              | undefined,
                            amountCurrencyOr(currency, market.fullyDilutedValuation.currency),
                            `${marketToken.id}:fullyDilutedValuation:${currency}`,
                          )
                        : undefined,
                      pricePercentChange24h:
                        materializedPct != null
                          ? createAmountSafe(
                              materializedPct,
                              currency,
                              `${marketToken.id}:pricePercentChange24h:${currency}`,
                            )
                          : undefined,
                      priceHigh52w:
                        highVal != null
                          ? createAmountSafe(
                              highVal as number | string | null | undefined,
                              amountCurrencyOr(currency, market?.priceHigh52W?.currency),
                              `${marketToken.id}:priceHigh52w:${currency}`,
                            )
                          : undefined,
                      priceLow52w:
                        lowVal != null
                          ? createAmountSafe(
                              lowVal as number | string | null | undefined,
                              amountCurrencyOr(currency, market?.priceLow52W?.currency),
                              `${marketToken.id}:priceLow52w:${currency}`,
                            )
                          : undefined,
                    }),
                  )
                }
              }
              if (markets.length > 0) {
                logResolver(
                  graphQLContext,
                  'debug',
                  'TokenProject.markets',
                  'from local token market fields',
                  {
                    projectId,
                    marketsCount: markets.length,
                  },
                )
              } else {
                builtAllFromLocal = false
              }
            }

            if (builtAllFromLocal && markets.length > 0) {
              // fall through to cache + return below
            } else {
              markets.length = 0

              // ✅ 批量查询市场数据（并行处理）
              //
              // Schema: markets(currencies: [Currency!]!): [TokenProjectMarket]
              // 要求验证：
              // 4. 每个 market 基于 token 和 currency 组合创建 ✅
              //
              // 使用 flatMap 和 map 为每个 token 和每个 currency 创建 market
              // 结果：markets 数组包含所有 token × currency 的组合
              // 例如：3 个 tokens × 2 个 currencies = 6 个 markets
              const marketDataPromises = tokenQueries.flatMap(
                ({ token, chain, address, localToken }) =>
                  uniqueCurrencies.map(async (currency) => {
                    try {
                      // 并行查询所有需要的市场数据
                      const [
                        marketData,
                        marketCap,
                        fullyDilutedValuation,
                        pricePercentChange24h,
                        priceHighLow52w,
                      ] = await Promise.all([
                        getTokenMarketData(chain, address, currency).catch(() => null),
                        getTokenMarketCap(chain, address, currency).catch(() => null),
                        getTokenFullyDilutedValuation(chain, address, currency).catch(() => null),
                        getTokenPricePercentChange(
                          chain,
                          address,
                          HistoryDurationEnum.Day,
                          currency,
                          { localToken },
                        ).catch(() => null),
                        getTokenPriceHighLow(chain, address, HistoryDurationEnum.Year, currency, {
                          localToken,
                        }).catch(() => null),
                      ])

                      return {
                        token,
                        chain,
                        address,
                        currency,
                        marketData,
                        marketCap,
                        fullyDilutedValuation,
                        pricePercentChange24h,
                        priceHighLow52w,
                      }
                    } catch (error) {
                      logResolver(
                        graphQLContext,
                        'debug',
                        'TokenProject.markets',
                        'fetch market failed',
                        {
                          tokenId: token.id || '',
                          chain,
                          address,
                          currency,
                          error: error instanceof Error ? error.message : String(error),
                        },
                      )
                      return null
                    }
                  }),
              )

              const marketDataResults = await Promise.all(marketDataPromises)

              // ✅ 构建 TokenProjectMarket 对象
              // 每个 market 基于 token 和 currency 组合创建
              // market.id 格式：`${token.id}:market:${currency}` 确保唯一性
              for (const result of marketDataResults) {
                if (!result) {
                  continue
                }

                const {
                  token,
                  chain,
                  address,
                  currency,
                  marketData,
                  marketCap,
                  fullyDilutedValuation,
                  pricePercentChange24h,
                  priceHighLow52w,
                } = result

                // ✅ 每个 market 的 ID 包含 token.id 和 currency，确保唯一性
                // 格式：`${token.id}:market:${currency}` 例如：`ETHEREUM:0x123:market:USD`
                // token 挂到 parent 上供 TokenProjectMarket 的 field resolver（priceHistory / pricePercentChange / priceHighLow）使用
                const marketToken = toTokenProjectMarketToken(token, chain, address)
                markets.push(
                  buildTokenProjectMarketParent({
                    id: `${marketToken.id}:market:${currency}`,
                    tokenProject: parent,
                    token: marketToken,
                    currency,
                    price: marketData?.price
                      ? createAmountSafe(
                          marketData.price.value as number | string | null | undefined,
                          amountCurrencyOr(currency, marketData.price.currency),
                          `${marketToken.id}:price:${currency}`,
                        )
                      : undefined,
                    marketCap: marketCap
                      ? createAmountSafe(
                          marketCap.value as number | string | null | undefined,
                          amountCurrencyOr(currency, marketCap.currency),
                          `${marketToken.id}:marketCap:${currency}`,
                        )
                      : undefined,
                    fullyDilutedValuation: fullyDilutedValuation
                      ? createAmountSafe(
                          fullyDilutedValuation.value as number | string | null | undefined,
                          amountCurrencyOr(currency, fullyDilutedValuation.currency),
                          `${marketToken.id}:fullyDilutedValuation:${currency}`,
                        )
                      : undefined,
                    pricePercentChange24h: pricePercentChange24h
                      ? createAmountSafe(
                          pricePercentChange24h.value as number | string | null | undefined,
                          amountCurrencyOr(currency, pricePercentChange24h.currency),
                          `${marketToken.id}:pricePercentChange24h:${currency}`,
                        )
                      : undefined,
                    // ✅ Schema (schema.ts:1026-1027): priceHigh52w: Amount, priceLow52w: Amount
                    priceHigh52w: priceHighLow52w?.high
                      ? createAmountSafe(
                          priceHighLow52w.high.value as number | string | null | undefined,
                          amountCurrencyOr(currency, priceHighLow52w.high.currency),
                          `${marketToken.id}:priceHigh52w:${currency}`,
                        )
                      : undefined,
                    priceLow52w: priceHighLow52w?.low
                      ? createAmountSafe(
                          priceHighLow52w.low.value as number | string | null | undefined,
                          amountCurrencyOr(currency, priceHighLow52w.low.currency),
                          `${marketToken.id}:priceLow52w:${currency}`,
                        )
                      : undefined,
                  }),
                )
              }
            }

            // ✅ 缓存结果
            // 要求验证：
            // 2. 缓存键必须包含排序后的 currencies 列表，确保一致性 ✅
            //
            // 使用与优先级 2 相同的缓存键格式，确保缓存一致性
            if (markets.length > 0) {
              try {
                const { setCached } = await import('../utils/graphQLcache.js')
                const { getTTLByKeySync } = await import('../utils/CacheTTL.js')
                const { CacheKeys } = await import('../utils/CacheKeyBuilder.js')

                // ✅ 使用统一的缓存键构建方法，确保与 CacheTTL 配置一致
                // Schema: markets(currencies: [Currency!]!): [TokenProjectMarket]
                const cacheKey = CacheKeys.tokenProjectMarkets({
                  projectId,
                  currencies: uniqueCurrencies,
                })
                const { CACHE_TTL } = await import('../utils/CacheTTL.js')
                const cacheTTL = getTTLByKeySync(cacheKey) || CACHE_TTL.TOKEN_PROJECT_MARKETS

                setCached(cacheKey, markets, cacheTTL)
                logResolver(graphQLContext, 'debug', 'TokenProject.markets', 'cached', {
                  marketsCount: markets.length,
                })
              } catch (error) {
                logResolver(graphQLContext, 'debug', 'TokenProject.markets', 'cache write failed', {
                  error: error instanceof Error ? error.message : String(error),
                })
              }
            }

            return markets
          } catch (error) {
            if (error instanceof AddressValidator.ValidationError) {
              logErrorWithContext('TokenProject.markets', error, graphQLContext)
              return [] as ResolversParentTypes['TokenProjectMarket'][]
            }
            logErrorWithContext('TokenProject.markets', error, graphQLContext)
            return [] as ResolversParentTypes['TokenProjectMarket'][]
          }
        },
        graphQLContext,
      ).catch((error) => {
        logErrorWithContext('TokenProject.markets', error, graphQLContext)
        return [] as ResolversParentTypes['TokenProjectMarket'][]
      })
    },
  },

  ProtectionInfo: {
    /**
     * Resolve ProtectionInfo.blockaidFees field
     * The blockaidFees field is already correctly formatted from the service,
     * but we add this resolver to ensure proper field mapping
     */
    blockaidFees: (
      parent: ResolversParentTypes['ProtectionInfo'],
    ): Maybe<ResolversParentTypes['BlockaidFees']> => {
      if (!parent?.blockaidFees) {
        return undefined
      }
      return {
        transfer: parent.blockaidFees.transfer ?? undefined,
        buy: parent.blockaidFees.buy ?? undefined,
        sell: parent.blockaidFees.sell ?? undefined,
      }
    },
  },

  BlockaidFees: {
    /**
     * Resolve BlockaidFees fields (transfer, buy, sell).
     * Upstream: `Maybe<T> = T | undefined` — absent/invalid values return undefined (not null).
     */
    transfer: (parent: ResolversParentTypes['BlockaidFees']): Maybe<number> => {
      const value = parent?.transfer
      if (value !== null && value !== undefined) {
        if (typeof value === 'number' && (isNaN(value) || !isFinite(value))) {
          return undefined
        }
        return value
      }
      return undefined
    },
    buy: (parent: ResolversParentTypes['BlockaidFees']): Maybe<number> => {
      const value = parent?.buy
      if (value !== null && value !== undefined) {
        if (typeof value === 'number' && (isNaN(value) || !isFinite(value))) {
          return undefined
        }
        return value
      }
      return undefined
    },
    sell: (parent: ResolversParentTypes['BlockaidFees']): Maybe<number> => {
      const value = parent?.sell
      if (value !== null && value !== undefined) {
        if (typeof value === 'number' && (isNaN(value) || !isFinite(value))) {
          return undefined
        }
        return value
      }
      return undefined
    },
  },

  TokenMarket: {
    /**
     * Resolve TokenMarket.id field
     * Format: "tokenMarket:{tokenId}:{currency}" or use existing id
     */
    id: (parent: Maybe<ResolversParentTypes['TokenMarket']>, _graphQLContext: GraphQLContext) => {
      if (!parent) {
        return undefined
      }
      // If id already exists, return it
      if (parent?.id !== null && parent?.id !== undefined) {
        return parent?.id
      }
      // Generate from token and currency
      const tokenId = parent?.token?.id || parent?.token?.address || undefined
      const currency =
        (parent?.price?.currency as Currency | undefined) || (CurrencyEnum.Usd as Currency)
      return `tokenMarket:${tokenId || 'unknown'}:${currency}`
    },

    /**
     * Resolve TokenMarket.volume field
     */
    volume: async (
      parent: ResolversParentTypes['TokenMarket'],
      args: TokenMarketVolumeArgs,
      graphQLContext: GraphQLContext,
    ): Promise<Maybe<ResolversParentTypes['TokenMarket']['volume']>> => {
      const { duration } = args
      const token = parent?.token
      const tokenParentForVolume = token as
        | (ResolversParentTypes['Token'] & { _localData?: LocalTokenDataSource })
        | undefined
      const localDataForVolume =
        tokenParentForVolume?._localData ??
        (tokenParentForVolume
          ? getLocalTokenFromContext(tokenParentForVolume, graphQLContext)
          : undefined)

      if (
        tokenParentForVolume?.chain &&
        (tokenParentForVolume.address || tokenParentForVolume.id)
      ) {
        try {
          const chainEarly = validateChain(tokenParentForVolume.chain, 'chain')
          const addressEarly = await validateAndNormalizeAddress(
            tokenParentForVolume.address || tokenParentForVolume.id,
            chainEarly,
            graphQLContext,
            'TokenMarket.volume',
          )
          if (addressEarly) {
            const { CacheKeys } = await import('../utils/CacheKeyBuilder.js')
            const currencyEarly = CurrencyEnum.Usd
            const cacheKeyEarly = `${CacheKeys.tokenMarket({
              chain: chainEarly,
              address: addressEarly,
              currency: currencyEarly,
            })}:volume:${duration}`
            const cachedVolumeEarly =
              graphQLContext.cacheDataSource.getCached<
                Maybe<ResolversParentTypes['TokenMarket']['volume']>
              >(cacheKeyEarly)
            if (cachedVolumeEarly != null) {
              return cachedVolumeEarly
            }

            if (localDataForVolume) {
              const amount = buildVolumeFromLocalSnapshot(
                localDataForVolume,
                duration,
                currencyEarly,
                chainEarly,
                addressEarly,
              )
              if (amount) {
                const resolved = {
                  id:
                    amount.id ||
                    `${chainEarly}:${addressEarly}:volume:${duration}:${currencyEarly}`,
                  value: amount.value,
                  currency: amount.currency || currencyEarly,
                  __typename: GraphQLTypename.Amount,
                } as Maybe<ResolversParentTypes['TokenMarket']['volume']>
                graphQLContext.cacheDataSource.setCached(
                  cacheKeyEarly,
                  resolved,
                  graphQLContext.cacheDataSource.getTTLByKey(cacheKeyEarly),
                )
                return resolved
              }
              // Local row present but no DAY volume — skip slow CacheHelper path (navbar search SLA).
              return undefined
            }
          }
        } catch {
          // fall through
        }
      }

      return measurePerformance<Maybe<ResolversParentTypes['TokenMarket']['volume']>>(
        'TokenMarket.volume',
        async (): Promise<Maybe<ResolversParentTypes['TokenMarket']['volume']>> => {
          try {
            // Extract and validate token info
            const tokenInfo = await extractTokenMarketInfo(
              parent,
              graphQLContext,
              'TokenMarket.volume',
            )
            if (!tokenInfo || !tokenInfo.chain || !tokenInfo.address || !tokenInfo.currency) {
              return undefined
            }

            // Use cache for volume data (short TTL as it changes frequently)
            const { CacheKeys } = await import('../utils/CacheKeyBuilder.js')
            const cacheKey = `${CacheKeys.tokenMarket({
              chain: tokenInfo.chain,
              address: tokenInfo.address,
              currency: tokenInfo.currency,
            })}:volume:${duration}`

            const tokenParentForVolume = parent?.token as
              | (ResolversParentTypes['Token'] & { _localData?: LocalTokenDataSource })
              | undefined
            const localDataForVolume =
              tokenParentForVolume?._localData ??
              (tokenParentForVolume
                ? getLocalTokenFromContext(tokenParentForVolume, graphQLContext)
                : undefined)

            const volume = await CacheHelper<Maybe<ResolversParentTypes['TokenMarket']['volume']>>(
              cacheKey,
              graphQLContext,
              async () => {
                logResolver(graphQLContext, 'debug', 'TokenMarket.volume', 'fetching volume', {
                  tokenId: token?.id || token?.address,
                  chain: token?.chain,
                  duration,
                })
                const volumeData = await getTokenVolume(
                  tokenInfo.chain,
                  tokenInfo.address,
                  duration,
                  tokenInfo.currency,
                  { localToken: localDataForVolume ?? undefined },
                )
                if (!volumeData) {
                  return undefined
                }

                // Validate value is not NaN or Infinity
                const value =
                  typeof volumeData.value === 'number'
                    ? volumeData.value
                    : parseFloat(String(volumeData.value || 0))
                if (isNaN(value) || !isFinite(value) || value < 0) {
                  getLogger().warn(
                    'TokenMarket.volume: Invalid volume value (NaN/Infinity/negative), filtering out',
                    {
                      ...graphQLContext.graphQLContextData,
                      address: tokenInfo.address,
                      originalValue: volumeData.value,
                    },
                  )
                  return undefined
                }

                return {
                  id:
                    volumeData.id ||
                    `${tokenInfo.chain}:${tokenInfo.address}:volume:${duration}:${tokenInfo.currency}`,
                  value,
                  currency: volumeData.currency || (tokenInfo.currency as Currency),
                  __typename: GraphQLTypename.Amount,
                } as ResolversParentTypes['TokenMarket']['volume']
              },
            )

            return volume
          } catch (error) {
            return handleResolverError('TokenMarket.volume', error, graphQLContext)
          }
        },
        graphQLContext,
      )
    },

    /**
     * Resolve TokenMarket.pricePercentChange field
     */
    pricePercentChange: async (
      parent: ResolversParentTypes['TokenMarket'],
      args: TokenMarketPricePercentChangeArgs,
      graphQLContext: GraphQLContext,
    ): Promise<Maybe<ResolversParentTypes['TokenMarket']['pricePercentChange']>> => {
      const { duration } = args
      const tokenParentForPricePercentChange = parent?.token as
        | (ResolversParentTypes['Token'] & { _localData?: LocalTokenDataSource })
        | undefined
      const localDataForPricePercentChange = tokenParentForPricePercentChange?._localData

      if (
        tokenParentForPricePercentChange?.chain &&
        (tokenParentForPricePercentChange.address || tokenParentForPricePercentChange.id)
      ) {
        try {
          const chainEarly = validateChain(tokenParentForPricePercentChange.chain, 'chain')
          const addressEarly = await validateAndNormalizeAddress(
            tokenParentForPricePercentChange.address || tokenParentForPricePercentChange.id,
            chainEarly,
            graphQLContext,
            'TokenMarket.pricePercentChange',
          )
          if (addressEarly) {
            const { CacheKeys } = await import('../utils/CacheKeyBuilder.js')
            const currencyEarly = CurrencyEnum.Usd
            const cacheKeyEarly = `${CacheKeys.tokenMarket({
              chain: chainEarly,
              address: addressEarly,
              currency: currencyEarly,
            })}:pricePercentChange:${duration}`
            const cachedChange =
              graphQLContext.cacheDataSource.getCached<
                Maybe<ResolversParentTypes['TokenMarket']['pricePercentChange']>
              >(cacheKeyEarly)
            if (cachedChange != null) {
              return cachedChange
            }

            const localForEarly = localDataForPricePercentChange
            if (localForEarly) {
              const amount = buildPricePercentChangeFromLocalSnapshot(
                localForEarly,
                duration,
                currencyEarly,
                chainEarly,
                addressEarly,
              )
              if (amount) {
                const resolved = {
                  id:
                    amount.id ||
                    `${chainEarly}:${addressEarly}:pricePercentChange:${duration}:${currencyEarly}`,
                  value: amount.value,
                  currency: amount.currency || currencyEarly,
                  __typename: GraphQLTypename.Amount,
                } as Maybe<ResolversParentTypes['TokenMarket']['pricePercentChange']>
                graphQLContext.cacheDataSource.setCached(
                  cacheKeyEarly,
                  resolved,
                  graphQLContext.cacheDataSource.getTTLByKey(cacheKeyEarly),
                )
                prefetchUpstreamPriceHistoryForPercentChange(chainEarly, addressEarly, duration)
                return resolved
              }
            }
          }
        } catch {
          // fall through
        }
      }

      return measurePerformance<Maybe<ResolversParentTypes['TokenMarket']['pricePercentChange']>>(
        'TokenMarket.pricePercentChange',
        async () => {
          try {
            // Extract and validate token info
            const tokenInfo = await extractTokenMarketInfo(
              parent,
              graphQLContext,
              'TokenMarket.pricePercentChange',
            )
            if (!tokenInfo || !tokenInfo.chain || !tokenInfo.address || !tokenInfo.currency) {
              logResolver(
                graphQLContext,
                'concise',
                'TokenMarket.pricePercentChange',
                'missing token info',
              )
              return undefined
            }

            // Use cache for price percent change data
            const { CacheKeys } = await import('../utils/CacheKeyBuilder.js')
            const cacheKey = `${CacheKeys.tokenMarket({
              chain: tokenInfo.chain,
              address: tokenInfo.address,
              currency: tokenInfo.currency,
            })}:pricePercentChange:${duration}`

            const priceChange = await CacheHelper<
              Maybe<ResolversParentTypes['TokenMarket']['pricePercentChange']>
            >(cacheKey, graphQLContext, async () => {
              logResolver(
                graphQLContext,
                'debug',
                'TokenMarket.pricePercentChange',
                'fetching price change',
                { address: tokenInfo.address },
              )

              const priceChangeData = await getTokenPricePercentChange(
                tokenInfo.chain,
                tokenInfo.address,
                duration,
                tokenInfo.currency,
                { localToken: localDataForPricePercentChange ?? undefined },
              )
              if (
                !priceChangeData ||
                priceChangeData.value === undefined ||
                priceChangeData.value === null ||
                isNaN(priceChangeData.value) ||
                !isFinite(priceChangeData.value)
              ) {
                logResolver(
                  graphQLContext,
                  'debug',
                  'TokenMarket.pricePercentChange',
                  'invalid or missing value',
                  {
                    address: tokenInfo.address,
                    originalValue: priceChangeData?.value,
                  },
                )
                return undefined
              }

              return {
                id:
                  priceChangeData.id ||
                  `${tokenInfo.chain}:${tokenInfo.address}:pricePercentChange:${duration}:${tokenInfo.currency}`,
                value: priceChangeData.value,
                currency: priceChangeData.currency || (tokenInfo.currency as Currency),
                __typename: GraphQLTypename.Amount,
              } as Maybe<ResolversParentTypes['TokenMarket']['pricePercentChange']>
            })

            return priceChange
          } catch (error) {
            return handleResolverError('TokenMarket.pricePercentChange', error, graphQLContext)
          }
        },
        graphQLContext,
      )
    },

    /**
     * Resolve TokenMarket.priceHighLow field
     */
    priceHighLow: async (
      parent: ResolversParentTypes['TokenMarket'],
      args: TokenMarketPriceHighLowArgs,
      graphQLContext: GraphQLContext,
    ): Promise<Maybe<ResolversParentTypes['TokenMarket']['priceHighLow']>> => {
      const { duration, highLow } = args

      return measurePerformance<Maybe<ResolversParentTypes['TokenMarket']['priceHighLow']>>(
        'TokenMarket.priceHighLow',
        async () => {
          try {
            // Extract and validate token info
            const tokenInfo = await extractTokenMarketInfo(
              parent,
              graphQLContext,
              'TokenMarket.priceHighLow',
            )
            if (!tokenInfo || !tokenInfo.chain || !tokenInfo.address || !tokenInfo.currency) {
              logResolver(
                graphQLContext,
                'concise',
                'TokenMarket.priceHighLow',
                'missing token info',
              )
              return undefined
            }

            // Use cache for price high/low data
            const { CacheKeys } = await import('../utils/CacheKeyBuilder.js')
            const cacheKey = `${CacheKeys.tokenMarket({
              chain: tokenInfo.chain,
              address: tokenInfo.address,
              currency: tokenInfo.currency,
            })}:priceHighLow:${duration}:${highLow || 'HIGH'}`

            const tokenParent = parent?.token as
              | (ResolversParentTypes['Token'] & { _localData?: LocalTokenDataSource })
              | undefined
            const localData = tokenParent?._localData

            const result = await CacheHelper<
              Maybe<ResolversParentTypes['TokenMarket']['priceHighLow']>
            >(cacheKey, graphQLContext, async () => {
              // Fetch price high/low from service (pass _localData to skip redundant getLocalToken ~1s)
              const priceHighLow = await getTokenPriceHighLow(
                tokenInfo.chain,
                tokenInfo.address,
                duration,
                tokenInfo.currency,
                { localToken: localData ?? undefined },
              )
              if (!priceHighLow || !priceHighLow.high || !priceHighLow.low) {
                logResolver(graphQLContext, 'concise', 'TokenMarket.priceHighLow', 'no data')
                return undefined
              }

              // Select the requested value based on highLow parameter
              let selectedAmount: AmountDataSource | null = null
              if (highLow === HighLowEnum.High) {
                selectedAmount = priceHighLow.high
                  ? {
                      ...priceHighLow.high,
                      __typename: GraphQLTypename.Amount,
                    }
                  : null
              } else if (highLow === HighLowEnum.Low) {
                selectedAmount = priceHighLow.low
                  ? {
                      ...priceHighLow.low,
                      __typename: GraphQLTypename.Amount,
                    }
                  : null
              } else {
                // Default to high if highLow is not specified
                const amount = priceHighLow.high || priceHighLow.low
                selectedAmount = amount
                  ? {
                      ...amount,
                      __typename: GraphQLTypename.Amount,
                    }
                  : null
              }

              if (!selectedAmount) {
                logResolver(
                  graphQLContext,
                  'concise',
                  'TokenMarket.priceHighLow',
                  'no data for highLow value',
                )
                return undefined
              }

              // Return Amount object matching GraphQL schema
              const value =
                typeof selectedAmount.value === 'number'
                  ? selectedAmount.value
                  : parseFloat(String(selectedAmount.value || 0))

              if (isNaN(value) || !isFinite(value)) {
                logResolver(graphQLContext, 'concise', 'TokenMarket.priceHighLow', 'invalid value')
                return undefined
              }

              return {
                id:
                  selectedAmount.id ||
                  `${tokenInfo.chain}:${tokenInfo.address}:priceHighLow:${highLow}:${duration}:${tokenInfo.currency}`,
                value,
                currency: selectedAmount.currency || (tokenInfo.currency as Currency),
                __typename: GraphQLTypename.Amount,
              } as Maybe<ResolversParentTypes['TokenMarket']['priceHighLow']>
            })

            return result
          } catch (error) {
            return handleResolverError('TokenMarket.priceHighLow', error, graphQLContext)
          }
        },
        graphQLContext,
      )
    },

    /**
     * Resolve TokenMarket.ohlc field
     */
    ohlc: async (
      parent: ResolversParentTypes['TokenMarket'],
      args: TokenMarketOhlcArgs,
      graphQLContext: GraphQLContext,
    ): Promise<Maybe<ResolversParentTypes['TokenMarket']['ohlc']>> => {
      const { duration } = args

      return measurePerformance<Maybe<ResolversParentTypes['TokenMarket']['ohlc']>>(
        'TokenMarket.ohlc',
        async () => {
          try {
            const tokenParentForOhlc = parent?.token as
              | (ResolversParentTypes['Token'] & { _localData?: LocalTokenDataSource })
              | undefined
            const localDataForOhlc = tokenParentForOhlc?._localData

            // Extract and validate token info
            const tokenInfo = await extractTokenMarketInfo(
              parent,
              graphQLContext,
              'TokenMarket.ohlc',
            )
            if (!tokenInfo || !tokenInfo.chain || !tokenInfo.address || !tokenInfo.currency) {
              logResolver(graphQLContext, 'concise', 'TokenMarket.ohlc', 'missing token info')
              return [] as ResolversParentTypes['TokenMarket']['ohlc']
            }

            // OHLC 专用键（与 CacheTTL.getTTLByKeySync、cacheWarmup 一致；勿再用 TokenMarket:...:ohlc: 以免 TTL 落到默认层）
            const { CacheKeys } = await import('../utils/CacheKeyBuilder.js')
            const cacheKey = CacheKeys.tokenMarketOhlc({
              chain: tokenInfo.chain,
              address: tokenInfo.address,
              currency: tokenInfo.currency,
              duration,
            })

            const ohlcData = await CacheHelper<Maybe<ResolversParentTypes['TokenMarket']['ohlc']>>(
              cacheKey,
              graphQLContext,
              async () => {
                // Fetch OHLC data from service (pass _localData to skip redundant getLocalToken ~1s)
                const ohlcDataResult = await getTokenOHLC(
                  tokenInfo.chain,
                  tokenInfo.address,
                  duration,
                  tokenInfo.currency,
                  { localToken: localDataForOhlc ?? undefined },
                )
                if (!ohlcDataResult || ohlcDataResult.length === 0) {
                  logResolver(graphQLContext, 'concise', 'TokenMarket.ohlc', 'no OHLC data')
                  return [] as ResolversParentTypes['TokenMarket']['ohlc']
                }

                // Map to ensure id is always a string
                return ohlcDataResult.map((item) => ({
                  ...item,
                  id: item.id || `${item.timestamp}_${tokenInfo.currency as Currency}`,
                  __typename: GraphQLTypename.TimestampedOhlc,
                })) as ResolversParentTypes['TokenMarket']['ohlc']
              },
            )

            return ohlcData
          } catch (error) {
            return handleResolverError('TokenMarket.ohlc', error, graphQLContext)
          }
        },
        graphQLContext,
      )
    },

    /**
     * Resolve TokenMarket.priceHistory field
     */
    priceHistory: async (
      parent: ResolversParentTypes['TokenMarket'],
      args: TokenMarketPriceHistoryArgs,
      graphQLContext: GraphQLContext,
    ): Promise<Maybe<ResolversParentTypes['TokenMarket']['priceHistory']>> => {
      const { duration, maxLength } = args

      return measurePerformance<Maybe<ResolversParentTypes['TokenMarket']['priceHistory']>>(
        'TokenMarket.priceHistory',
        async () => {
          try {
            // Extract and validate token info
            const tokenInfo = await extractTokenMarketInfo(
              parent,
              graphQLContext,
              'TokenMarket.priceHistory',
            )
            if (!tokenInfo || !tokenInfo.chain || !tokenInfo.address || !tokenInfo.currency) {
              logResolver(
                graphQLContext,
                'concise',
                'TokenMarket.priceHistory',
                'missing token info',
              )
              return [] as ResolversParentTypes['TokenMarket']['priceHistory']
            }

            // Use cache for price history data (include maxLength in cache key if specified)
            const { CacheKeys } = await import('../utils/CacheKeyBuilder.js')
            const cacheKey =
              maxLength && typeof maxLength === 'number' && maxLength > 0
                ? `${CacheKeys.tokenPriceHistory({
                    chain: tokenInfo.chain,
                    address: tokenInfo.address,
                    currency: tokenInfo.currency,
                    duration,
                  })}:maxLength:${maxLength}`
                : CacheKeys.tokenPriceHistory({
                    chain: tokenInfo.chain,
                    address: tokenInfo.address,
                    currency: tokenInfo.currency,
                    duration,
                  })

            const priceHistory = await CacheHelper<
              Maybe<ResolversParentTypes['TokenMarket']['priceHistory']>
            >(cacheKey, graphQLContext, async () => {
              // Fetch price history from service
              const priceHistoryData = await getTokenPriceHistory(
                tokenInfo.chain,
                tokenInfo.address,
                duration,
                tokenInfo.currency,
              )
              if (!priceHistoryData || priceHistoryData.length === 0) {
                logResolver(
                  graphQLContext,
                  'concise',
                  'TokenMarket.priceHistory',
                  'no price history data',
                )
                return [] as ResolversParentTypes['TokenMarket']['priceHistory']
              }

              // Apply maxLength limit if specified
              const result =
                maxLength &&
                typeof maxLength === 'number' &&
                maxLength > 0 &&
                priceHistoryData.length > maxLength
                  ? priceHistoryData.slice(0, maxLength)
                  : priceHistoryData

              return result.map((item) => ({
                ...item,
                id: item.id || `${item.timestamp}_${tokenInfo.currency as Currency}`,
                __typename: GraphQLTypename.TimestampedAmount,
              })) as ResolversParentTypes['TokenMarket']['priceHistory']
            })

            return priceHistory
          } catch (error) {
            return handleResolverError('TokenMarket.priceHistory', error, graphQLContext)
          }
        },
        graphQLContext,
      )
    },

    /**
     * Resolve TokenMarket.historicalVolume field
     *
     * Data Priority:
     * 1. Parent object historicalVolume (if already resolved/cached)
     * 2. GraphQLContext.unifiedDataSourceStructure.historical (if available)
     * 3. Cache (dedicated cache for historical volume data)
     * 4. Service query (fetch from getTokenHistoricalVolume service)
     */
    historicalVolume: async (
      parent: ResolversParentTypes['TokenMarket'] & {
        historicalVolume?: Maybe<ResolversParentTypes['TokenMarket']['historicalVolume']>
      },
      args: TokenMarketHistoricalVolumeArgs,
      graphQLContext: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<Maybe<ResolversParentTypes['TokenMarket']['historicalVolume']>> => {
      const { duration } = args

      return measurePerformance<Maybe<ResolversParentTypes['TokenMarket']['historicalVolume']>>(
        'TokenMarket.historicalVolume',
        async () => {
          try {
            // Extract and validate token info
            const tokenInfo = await extractTokenMarketInfo(
              parent,
              graphQLContext,
              'TokenMarket.historicalVolume',
            )
            if (!tokenInfo || !tokenInfo.chain || !tokenInfo.address || !tokenInfo.currency) {
              logResolver(
                graphQLContext,
                'concise',
                'TokenMarket.historicalVolume',
                'missing token info',
              )
              return [] as ResolversParentTypes['TokenMarket']['historicalVolume']
            }

            // Validate duration (historical data only supports DAY, WEEK, MONTH, YEAR, MAX)
            if (!validateHistoricalDataDuration(duration, graphQLContext, 'historicalVolume')) {
              logResolver(
                graphQLContext,
                'concise',
                'TokenMarket.historicalVolume',
                'invalid duration',
              )
              return [] as ResolversParentTypes['TokenMarket']['historicalVolume']
            }

            // ✅ 优先级 1: 从父对象中获取 historicalVolume（如果已解析）
            if (
              parent.historicalVolume !== null &&
              parent.historicalVolume !== undefined &&
              Array.isArray(parent.historicalVolume)
            ) {
              logResolver(graphQLContext, 'debug', 'TokenMarket.historicalVolume', 'from parent', {
                address: tokenInfo.address,
              })
              return parent.historicalVolume as ResolversParentTypes['TokenMarket']['historicalVolume']
            }

            // ✅ 优先级 2: 从 GraphQLContext.unifiedDataSourceStructure.historical 中获取数据
            // 使用 hasRequestedField 检查是否请求了 historicalVolume 字段
            if (
              info &&
              hasRequestedField(info, ['market', 'historicalVolume']) &&
              graphQLContext.unifiedDataSourceStructure?.historical?.volume
            ) {
              const chainId = String(getChainId(tokenInfo.chain))
              const historicalVolumeData =
                graphQLContext.unifiedDataSourceStructure.historical.volume[chainId]?.[
                  tokenInfo.address.toLowerCase()
                ]

              if (
                historicalVolumeData &&
                Array.isArray(historicalVolumeData) &&
                historicalVolumeData.length > 0
              ) {
                // 根据 duration 过滤数据点
                const now = getCurrentUnixTimestamp()
                const durationSeconds =
                  duration === HistoryDurationEnum.Day
                    ? 86400
                    : duration === HistoryDurationEnum.Week
                    ? 604800
                    : duration === HistoryDurationEnum.Month
                    ? 2592000
                    : duration === HistoryDurationEnum.Year
                    ? 31536000
                    : 31536000 // MAX

                const filteredData = historicalVolumeData
                  .map((point) => {
                    // 转换 timestamp（如果是毫秒，转换为秒）
                    let timestamp =
                      typeof point.timestamp === 'number'
                        ? point.timestamp
                        : parseInt(String(point.timestamp || 0), 10)
                    if (timestamp > 1e12) {
                      timestamp = Math.floor(timestamp / 1000) // 毫秒转秒
                    }

                    if (isNaN(timestamp) || !isFinite(timestamp) || timestamp <= 0) {
                      return null
                    }

                    // 检查是否在 duration 范围内
                    if (timestamp < now - durationSeconds) {
                      return null
                    }

                    const value =
                      typeof point.value === 'number'
                        ? point.value
                        : parseFloat(String(point.value || 0))
                    if (isNaN(value) || !isFinite(value) || value < 0) {
                      return null
                    }

                    return {
                      id: `${timestamp}_${tokenInfo.currency as Currency}`,
                      timestamp,
                      value,
                      currency: (point.currency && typeof point.currency === 'string'
                        ? point.currency.toUpperCase()
                        : tokenInfo.currency) as Currency,
                      __typename: GraphQLTypename.TimestampedAmount,
                    } as ResolversParentTypes['TimestampedAmount']
                  })
                  .filter(
                    (item): item is ResolversParentTypes['TimestampedAmount'] => item !== null,
                  )
                  .sort((a, b) => a.timestamp - b.timestamp)

                if (filteredData.length > 0) {
                  // 缓存结果
                  const { CacheKeys } = await import('../utils/CacheKeyBuilder.js')
                  const { setCached } = await import('../utils/graphQLcache.js')
                  const { getTTLByKeySync } = await import('../utils/CacheTTL.js')
                  const cacheKey = `${CacheKeys.tokenMarket({
                    chain: tokenInfo.chain,
                    address: tokenInfo.address,
                    currency: tokenInfo.currency,
                  })}:historicalVolume:${duration}`
                  setCached(cacheKey, filteredData, getTTLByKeySync(cacheKey))

                  logResolver(
                    graphQLContext,
                    'debug',
                    'TokenMarket.historicalVolume',
                    'from unifiedDataSourceStructure',
                    {
                      address: tokenInfo.address,
                      duration,
                      count: filteredData.length,
                    },
                  )

                  return filteredData as ResolversParentTypes['TokenMarket']['historicalVolume']
                }
              }
            }

            // ✅ 优先级 3: 检查缓存（使用 withCache，但优化日志输出）
            const { CacheKeys } = await import('../utils/CacheKeyBuilder.js')
            const cacheKey = `${CacheKeys.tokenMarket({
              chain: tokenInfo.chain,
              address: tokenInfo.address,
              currency: tokenInfo.currency,
            })}:historicalVolume:${duration}`

            const historicalVolume = await CacheHelper<
              Maybe<ResolversParentTypes['TokenMarket']['historicalVolume']>
            >(cacheKey, graphQLContext, async () => {
              logResolver(graphQLContext, 'debug', 'TokenMarket.historicalVolume', 'fetching', {
                address: tokenInfo.address,
              })

              const historicalVolumeData = await getTokenHistoricalVolume(
                tokenInfo.chain,
                tokenInfo.address,
                duration,
                tokenInfo.currency,
              )
              if (!historicalVolumeData || historicalVolumeData.length === 0) {
                logResolver(graphQLContext, 'concise', 'TokenMarket.historicalVolume', 'no data')
                return [] as ResolversParentTypes['TokenMarket']['historicalVolume']
              }

              // Map to ensure id is always a string
              return historicalVolumeData.map((item) => ({
                ...item,
                id: item.id || `${item.timestamp}_${tokenInfo.currency as Currency}`,
                __typename: GraphQLTypename.TimestampedAmount,
              })) as ResolversParentTypes['TokenMarket']['historicalVolume']
            })

            return historicalVolume
          } catch (error) {
            return handleResolverError('TokenMarket.historicalVolume', error, graphQLContext)
          }
        },
        graphQLContext,
      )
    },

    /**
     * Resolve TokenMarket.historicalTvl field
     */
    historicalTvl: async (
      parent: ResolversParentTypes['TokenMarket'],
      args: TokenMarketHistoricalTvlArgs,
      graphQLContext: GraphQLContext,
    ): Promise<Maybe<ResolversParentTypes['TokenMarket']['historicalTvl']>> => {
      const { duration } = args

      return measurePerformance<Maybe<ResolversParentTypes['TokenMarket']['historicalTvl']>>(
        'TokenMarket.historicalTvl',
        async () => {
          try {
            // Extract and validate token info
            const tokenInfo = await extractTokenMarketInfo(
              parent,
              graphQLContext,
              'TokenMarket.historicalTvl',
            )
            if (!tokenInfo || !tokenInfo.chain || !tokenInfo.address || !tokenInfo.currency) {
              logResolver(
                graphQLContext,
                'concise',
                'TokenMarket.historicalTvl',
                'missing token info',
              )
              return [] as ResolversParentTypes['TokenMarket']['historicalTvl']
            }

            // Validate duration (historical data only supports DAY, WEEK, MONTH, YEAR, MAX)
            if (!validateHistoricalDataDuration(duration, graphQLContext, 'historicalTvl')) {
              logResolver(
                graphQLContext,
                'concise',
                'TokenMarket.historicalTvl',
                'invalid duration',
              )
              return [] as ResolversParentTypes['TokenMarket']['historicalTvl']
            }

            // Use cache for historical TVL data
            const { CacheKeys } = await import('../utils/CacheKeyBuilder.js')
            const cacheKey = `${CacheKeys.tokenMarket({
              chain: tokenInfo.chain,
              address: tokenInfo.address,
              currency: tokenInfo.currency,
            })}:historicalTvl:${duration}`

            const historicalTVL = await CacheHelper<
              Maybe<ResolversParentTypes['TokenMarket']['historicalTvl']>
            >(cacheKey, graphQLContext, async () => {
              logResolver(graphQLContext, 'debug', 'TokenMarket.historicalTvl', 'fetching', {
                address: tokenInfo.address,
              })

              const historicalTVLData = await getTokenHistoricalTVL(
                tokenInfo.chain,
                tokenInfo.address,
                duration,
                tokenInfo.currency,
              )
              if (!historicalTVLData || historicalTVLData.length === 0) {
                logResolver(graphQLContext, 'concise', 'TokenMarket.historicalTvl', 'no data')
                return [] as ResolversParentTypes['TokenMarket']['historicalTvl']
              }

              // Map to ensure id is always a string
              return historicalTVLData.map((item) => ({
                ...item,
                id: item.id || `${item.timestamp}_${tokenInfo.currency as Currency}`,
                __typename: GraphQLTypename.TimestampedAmount,
              })) as ResolversParentTypes['TokenMarket']['historicalTvl']
            })

            return historicalTVL
          } catch (error) {
            return handleResolverError('TokenMarket.historicalTvl', error, graphQLContext)
          }
        },
        graphQLContext,
      )
    },

    /**
     * Resolve TokenMarket.fullyDilutedValuation field
     */
    fullyDilutedValuation: async (
      parent: ResolversParentTypes['TokenMarket'],
      args: TokenMarketFullyDilutedValuationArgs,
      graphQLContext: GraphQLContext,
    ): Promise<Maybe<ResolversParentTypes['TokenMarket']['fullyDilutedValuation']>> => {
      const { currency: currencyArg } = args

      return measurePerformance<
        Maybe<ResolversParentTypes['TokenMarket']['fullyDilutedValuation']>
      >(
        'TokenMarket.fullyDilutedValuation',
        async () => {
          try {
            // Priority 1: Try to get from local data first (from localTokens.json)
            // fullyDilutedValuation exists in localTokens.json under market.fullyDilutedValuation
            if (parent.fullyDilutedValuation) {
              const fdv = parent.fullyDilutedValuation
              const fdvCurrency = fdv.currency as Currency | undefined
              const skipParent =
                currencyArg != null && fdvCurrency != null && fdvCurrency !== currencyArg
              if (!skipParent) {
                const numValue =
                  typeof fdv.value === 'number' ? fdv.value : parseFloat(String(fdv.value || 0))
                if (!isNaN(numValue) && isFinite(numValue) && numValue >= 0) {
                  logResolver(
                    graphQLContext,
                    'debug',
                    'TokenMarket.fullyDilutedValuation',
                    'from localTokens',
                    {
                      value: numValue,
                      currency: fdv.currency as Currency,
                    },
                  )
                  return {
                    id: fdv.id || `fdv_${parent.token?.id || 'unknown'}_${fdv.currency}`,
                    value: numValue,
                    currency: fdv.currency as Currency,
                    __typename: GraphQLTypename.Amount,
                  } as Maybe<ResolversParentTypes['TokenMarket']['fullyDilutedValuation']>
                }
                logResolver(
                  graphQLContext,
                  'debug',
                  'TokenMarket.fullyDilutedValuation',
                  'invalid value in local data',
                  {
                    fdv,
                  },
                )
                return undefined
              }
            }

            // Extract and validate token info
            const tokenInfo = await extractTokenMarketInfo(
              parent,
              graphQLContext,
              'TokenMarket.fullyDilutedValuation',
            )
            if (!tokenInfo || !tokenInfo.chain || !tokenInfo.address || !tokenInfo.currency) {
              logResolver(
                graphQLContext,
                'concise',
                'TokenMarket.fullyDilutedValuation',
                'missing token info',
              )
              return undefined
            }

            const denomination = (currencyArg ?? tokenInfo.currency) as Currency
            // Fetch fully diluted valuation from service
            const fdv = await getTokenFullyDilutedValuation(
              tokenInfo.chain,
              tokenInfo.address,
              denomination,
            )
            if (!fdv) {
              return undefined
            }
            const numValue =
              typeof fdv.value === 'number' ? fdv.value : parseFloat(String(fdv.value || 0))
            if (isNaN(numValue) || !isFinite(numValue) || numValue < 0) {
              logResolver(
                graphQLContext,
                'debug',
                'TokenMarket.fullyDilutedValuation',
                'invalid value, filtering out',
                { address: tokenInfo.address, originalValue: fdv.value },
              )
              return undefined
            }
            return {
              id:
                fdv.id ||
                `fdv_${parent.token?.id || tokenInfo.address}_${
                  fdv.currency || tokenInfo.currency
                }`,
              value: numValue,
              currency: fdv.currency || (tokenInfo.currency as Currency),
              __typename: GraphQLTypename.Amount,
            } as Maybe<ResolversParentTypes['TokenMarket']['fullyDilutedValuation']>
          } catch (error) {
            return handleResolverError('TokenMarket.fullyDilutedValuation', error, graphQLContext)
          }
        },
        graphQLContext,
      )
    },

    /**
     * Resolve TokenMarket.totalValueLocked field
     * Returns totalValueLocked from parent object or local data
     */
    totalValueLocked: async (
      parent: ResolversParentTypes['TokenMarket'],
      args: TokenMarketTotalValueLockedArgs,
      graphQLContext: GraphQLContext,
    ): Promise<Maybe<ResolversParentTypes['TokenMarket']['totalValueLocked']>> => {
      const { currency: currencyArg } = args
      const defaultDenominationCurrency = (currencyArg ?? CurrencyEnum.Usd) as Currency
      // If already set on parent (from Token.market resolver), return it
      const tvl = parent.totalValueLocked
      if (tvl && tvl.value !== null && tvl.value !== undefined) {
        const tvlCur = tvl.currency as Currency | undefined
        const skipParent = currencyArg != null && tvlCur != null && tvlCur !== currencyArg
        if (!skipParent) {
          const tvlCurrency = tvlCur || defaultDenominationCurrency
          const numValue =
            typeof tvl.value === 'number' ? tvl.value : parseFloat(String(tvl.value || 0))
          if (isNaN(numValue) || !isFinite(numValue) || numValue < 0) {
            logResolver(
              graphQLContext,
              'debug',
              'TokenMarket.totalValueLocked',
              'invalid value, filtering out',
              { originalValue: tvl.value },
            )
            return undefined
          }
          return {
            id: tvl.id || `tvl_${parent.token?.id || 'unknown'}_${tvlCurrency}`,
            value: numValue,
            currency: tvlCurrency as Currency,
          } as Maybe<ResolversParentTypes['TokenMarket']['totalValueLocked']>
        }
      }

      return measurePerformance<Maybe<ResolversParentTypes['TokenMarket']['totalValueLocked']>>(
        'TokenMarket.totalValueLocked',
        async () => {
          try {
            // Try to get from local data first
            const tvl = parent.totalValueLocked
            if (tvl && 'value' in tvl && tvl.value !== null && tvl.value !== undefined) {
              const tvlCur =
                'currency' in tvl && tvl.currency ? (tvl.currency as Currency) : undefined
              const skipParent = currencyArg != null && tvlCur != null && tvlCur !== currencyArg
              if (!skipParent) {
                const numValue =
                  typeof tvl.value === 'number' ? tvl.value : parseFloat(String(tvl.value || 0))
                if (!isNaN(numValue) && isFinite(numValue) && numValue >= 0) {
                  const rowCurrency = tvlCur ?? defaultDenominationCurrency
                  const result: Maybe<ResolversParentTypes['TokenMarket']['totalValueLocked']> = {
                    id:
                      'id' in tvl && tvl.id
                        ? tvl.id
                        : `tvl_${parent.token?.id || 'unknown'}_${rowCurrency}`,
                    value: numValue,
                    currency: rowCurrency,
                    __typename: GraphQLTypename.Amount,
                  }
                  return result as Maybe<ResolversParentTypes['TokenMarket']['totalValueLocked']>
                }
                return undefined
              }
            }

            // If not in local data, try to get from service
            const tokenInfo = await extractTokenMarketInfo(
              parent,
              graphQLContext,
              'TokenMarket.totalValueLocked',
            )
            if (!tokenInfo || !tokenInfo.chain || !tokenInfo.address || !tokenInfo.currency) {
              logResolver(
                graphQLContext,
                'concise',
                'TokenMarket.totalValueLocked',
                'missing token info',
              )
              return undefined
            }
            const marketCurrency = (currencyArg ?? tokenInfo.currency) as Currency
            const marketData = await getTokenMarketData(
              tokenInfo.chain,
              tokenInfo.address,
              marketCurrency,
            )
            if (!marketData) {
              logResolver(
                graphQLContext,
                'concise',
                'TokenMarket.totalValueLocked',
                'no market data',
              )
              return undefined
            }
            if (!marketData.totalValueLocked) {
              return undefined
            }
            const tvlCurrency = marketData.totalValueLocked.currency || marketCurrency
            const numValue =
              typeof marketData.totalValueLocked.value === 'number'
                ? marketData.totalValueLocked.value
                : parseFloat(String(marketData.totalValueLocked.value || 0))
            if (isNaN(numValue) || !isFinite(numValue) || numValue < 0) {
              logResolver(
                graphQLContext,
                'debug',
                'TokenMarket.totalValueLocked',
                'invalid value, filtering out',
                {
                  address: tokenInfo.address,
                  originalValue: marketData.totalValueLocked.value,
                },
              )
              return undefined
            }
            return {
              id:
                marketData.totalValueLocked.id ||
                `tvl_${parent.token?.id || tokenInfo.address}_${tvlCurrency}`,
              value: numValue,
              currency: tvlCurrency,
              __typename: GraphQLTypename.Amount,
            } as Maybe<ResolversParentTypes['TokenMarket']['totalValueLocked']>
          } catch (error) {
            return handleResolverError('TokenMarket.totalValueLocked', error, graphQLContext)
          }
        },
        graphQLContext,
      )
    },
  },

  Amount: {
    /**
     * Resolve Amount.id field
     * Generate a unique ID based on value and currency
     */
    id: (
      parent: Maybe<ResolversParentTypes['Amount']>,
      graphQLContext: GraphQLContext,
    ): Maybe<string> => {
      if (!parent) {
        logResolver(graphQLContext, 'concise', 'Amount.id', 'missing parent')
        return undefined
      }
      if (parent.id !== null && parent.id !== undefined) {
        logResolver(graphQLContext, 'debug', 'Amount.id', 'using existing id', { id: parent.id })
        return parent.id
      }
      // Generate ID from value and currency
      const value = parent.value || 0
      const currency = (parent.currency as Maybe<Currency>) || CurrencyEnum.Usd
      const id = `amount_${currency}_${value}`
      logResolver(graphQLContext, 'debug', 'Amount.id', 'generated id', { id })
      return id
    },

    /**
     * Resolve Amount.currency field
     * Validates and normalizes currency value
     * Schema: currency: Currency (optional)
     */
    currency: (
      parent: Maybe<ResolversParentTypes['Amount']>,
      graphQLContext: GraphQLContext,
    ): Maybe<Currency> => {
      if (!parent) {
        logResolver(graphQLContext, 'concise', 'Amount.currency', 'missing parent')
        return undefined
      }
      const currency = parent.currency
      // Validate currency is a valid Currency enum value
      if (currency === CurrencyEnum.Usd || currency === CurrencyEnum.Eth) {
        logResolver(graphQLContext, 'debug', 'Amount.currency', 'valid currency', { currency })
        return currency as Currency
      }
      // If currency is invalid or missing, default to USD
      logResolver(
        graphQLContext,
        'debug',
        'Amount.currency',
        'invalid currency, defaulting to USD',
        { currency },
      )
      return CurrencyEnum.Usd as Currency
    },

    /**
     * Resolve Amount.value field
     * Validates value is a valid finite number (not NaN/Infinity)
     * Schema: value: Float! (required)
     */
    value: (
      parent: Maybe<ResolversParentTypes['Amount']>,
      graphQLContext: GraphQLContext,
    ): number => {
      const errorContext = createTokenResolverErrorContext(
        'Amount.value',
        {
          value: parent?.value,
          currency: parent?.currency,
        },
        graphQLContext,
      )
      if (!parent) {
        logResolver(graphQLContext, 'concise', 'Amount.value', 'missing parent')
        return 0
      }
      const value = parent.value
      // Validate value is a valid number
      if (typeof value !== 'number') {
        logResolver(graphQLContext, 'debug', 'Amount.value', 'invalid value type', {
          ...errorContext,
          originalValue: value,
          type: typeof value,
        })
        return 0
      }
      // Validate value is not NaN or Infinity
      if (isNaN(value) || !isFinite(value)) {
        logResolver(graphQLContext, 'debug', 'Amount.value', 'invalid value, returning 0', {
          ...errorContext,
          originalValue: value,
        })
        return 0
      }
      return value
    },
  },

  TimestampedAmount: {
    /**
     * Resolve TimestampedAmount.id field
     * Generate a unique ID based on timestamp, value and currency
     */
    id: (
      parent: Maybe<ResolversParentTypes['TimestampedAmount']>,
      graphQLContext: GraphQLContext,
    ) => {
      if (!parent) {
        logResolver(graphQLContext, 'concise', 'TimestampedAmount.id', 'missing parent')
        return undefined
      }
      if (parent.id !== null && parent.id !== undefined) {
        logResolver(graphQLContext, 'debug', 'TimestampedAmount.id', 'using existing id', {
          id: parent.id,
        })
        return parent.id
      }
      // Generate ID from timestamp, value and currency
      const timestamp = parent.timestamp || 0
      const value = parent.value || 0
      const currency = (parent.currency as Maybe<Currency>) || CurrencyEnum.Usd
      const id = `timestamped_amount_${timestamp}_${currency}_${value}`
      logResolver(graphQLContext, 'debug', 'TimestampedAmount.id', 'generated id', { id })
      return id
    },

    /**
     * Resolve TimestampedAmount.currency field
     * Validates and normalizes currency value
     * Schema: currency: Currency (optional, from IAmount interface)
     */
    currency: (
      parent: Maybe<ResolversParentTypes['TimestampedAmount']>,
      graphQLContext: GraphQLContext,
    ): Maybe<Currency> => {
      if (!parent) {
        logResolver(graphQLContext, 'concise', 'TimestampedAmount.currency', 'missing parent')
        return undefined
      }
      const currency = parent.currency
      // Validate currency is a valid Currency enum value
      if (currency === CurrencyEnum.Usd || currency === CurrencyEnum.Eth) {
        logResolver(graphQLContext, 'debug', 'TimestampedAmount.currency', 'valid currency', {
          currency,
        })
        return currency as Currency
      }
      // If currency is invalid or missing, default to USD
      logResolver(
        graphQLContext,
        'debug',
        'TimestampedAmount.currency',
        'invalid currency, defaulting to USD',
        { currency },
      )
      return CurrencyEnum.Usd as Currency
    },

    /**
     * Resolve TimestampedAmount.value field
     * Validates value is a valid finite number (not NaN/Infinity)
     * Schema: value: Float! (required, from IAmount interface)
     */
    value: (
      parent: Maybe<ResolversParentTypes['TimestampedAmount']>,
      graphQLContext: GraphQLContext,
    ): number => {
      const errorContext = createTokenResolverErrorContext(
        'TimestampedAmount.value',
        {
          value: parent?.value,
          currency: parent?.currency,
          timestamp: parent?.timestamp,
        },
        graphQLContext,
      )
      if (!parent) {
        logResolver(graphQLContext, 'concise', 'TimestampedAmount.value', 'missing parent')
        return 0
      }
      const value = parent.value
      // Validate value is a valid number
      if (typeof value !== 'number') {
        logResolver(graphQLContext, 'debug', 'TimestampedAmount.value', 'invalid value type', {
          ...errorContext,
          originalValue: value,
          type: typeof value,
        })
        return 0
      }
      // Validate value is not NaN or Infinity
      if (isNaN(value) || !isFinite(value)) {
        logResolver(
          graphQLContext,
          'debug',
          'TimestampedAmount.value',
          'invalid value, returning 0',
          {
            ...errorContext,
            originalValue: value,
          },
        )
        return 0
      }
      return value
    },

    /**
     * Resolve TimestampedAmount.timestamp field
     * Validates timestamp is a valid integer (Unix timestamp in seconds)
     * Schema: timestamp: Int! (required)
     */
    timestamp: (
      parent: Maybe<ResolversParentTypes['TimestampedAmount']>,
      graphQLContext: GraphQLContext,
    ): number => {
      const errorContext = createTokenResolverErrorContext(
        'TimestampedAmount.timestamp',
        {
          value: parent?.value,
          currency: parent?.currency,
          timestamp: parent?.timestamp,
        },
        graphQLContext,
      )
      if (!parent) {
        logResolver(graphQLContext, 'concise', 'TimestampedAmount.timestamp', 'missing parent')
        return 0
      }
      const timestamp = parent.timestamp
      // Validate timestamp is a valid number
      if (typeof timestamp !== 'number') {
        logResolver(
          graphQLContext,
          'debug',
          'TimestampedAmount.timestamp',
          'invalid timestamp type',
          {
            ...errorContext,
            originalTimestamp: timestamp,
            type: typeof timestamp,
          },
        )
        return 0
      }
      // Validate timestamp is not NaN or Infinity, and is a valid integer
      if (isNaN(timestamp) || !isFinite(timestamp)) {
        logResolver(
          graphQLContext,
          'debug',
          'TimestampedAmount.timestamp',
          'invalid timestamp, returning 0',
          {
            ...errorContext,
            originalTimestamp: timestamp,
          },
        )
        return 0
      }
      // Ensure timestamp is an integer (Unix timestamp should be in seconds)
      return Math.floor(timestamp)
    },
  },

  TimestampedOhlc: {
    /**
     * Resolve TimestampedOhlc.id field
     * Generate a unique ID based on timestamp, open, high, low, close and currency
     */
    id: (
      parent: Maybe<ResolversParentTypes['TimestampedOhlc']>,
      graphQLContext: GraphQLContext,
    ) => {
      if (!parent) {
        logResolver(graphQLContext, 'concise', 'TimestampedOhlc.id', 'missing parent')
        return undefined
      }
      if (parent.id !== null && parent.id !== undefined) {
        logResolver(graphQLContext, 'debug', 'TimestampedOhlc.id', 'using existing id', {
          id: parent.id,
        })
        return parent.id
      }
      const timestamp = parent.timestamp || 0
      const open = parent.open?.value || 0
      const high = parent.high?.value || 0
      const low = parent.low?.value || 0
      const close = parent.close?.value || 0
      const currency = (parent.open?.currency as Maybe<Currency>) || CurrencyEnum.Usd
      const id = `timestamped_ohlc_${timestamp}_${
        currency as CurrencyType
      }_${open}_${high}_${low}_${close}`
      logResolver(graphQLContext, 'debug', 'TimestampedOhlc.id', 'generated id', { id })
      return id
    },

    /**
     * Resolve TimestampedOhlc.timestamp field
     * Validates timestamp is a valid integer (Unix timestamp in seconds)
     * Schema: timestamp: Int! (required)
     */
    timestamp: (
      parent: Maybe<ResolversParentTypes['TimestampedOhlc']>,
      graphQLContext: GraphQLContext,
    ): number => {
      const errorContext = createTokenResolverErrorContext(
        'TimestampedOhlc.timestamp',
        {
          timestamp: parent?.timestamp,
          open: parent?.open,
          high: parent?.high,
          low: parent?.low,
          close: parent?.close,
        },
        graphQLContext,
      )
      if (!parent) {
        logResolver(graphQLContext, 'concise', 'TimestampedOhlc.timestamp', 'missing parent')
        return 0
      }
      const timestamp = parent.timestamp
      // Validate timestamp is a valid number
      if (typeof timestamp !== 'number') {
        logResolver(
          graphQLContext,
          'debug',
          'TimestampedOhlc.timestamp',
          'invalid timestamp type',
          {
            ...errorContext,
            originalTimestamp: timestamp,
            type: typeof timestamp,
          },
        )
        return 0
      }
      // Validate timestamp is not NaN or Infinity
      if (isNaN(timestamp) || !isFinite(timestamp)) {
        logResolver(
          graphQLContext,
          'debug',
          'TimestampedOhlc.timestamp',
          'invalid timestamp, returning 0',
          {
            ...errorContext,
            originalTimestamp: timestamp,
          },
        )
        return 0
      }
      // Ensure timestamp is an integer (Unix timestamp should be in seconds)
      return Math.floor(timestamp)
    },

    /**
     * Resolve TimestampedOhlc.open field
     * Returns open Amount (validation handled by Amount resolver)
     * Schema: open: Amount! (required)
     */
    open: (
      parent: Maybe<ResolversParentTypes['TimestampedOhlc']>,
      graphQLContext: GraphQLContext,
    ): Maybe<ResolversParentTypes['Amount']> => {
      if (!parent) {
        logResolver(graphQLContext, 'concise', 'TimestampedOhlc.open', 'missing parent')
        return undefined
      }
      const open = parent.open as Maybe<ResolversParentTypes['Amount']>
      if (!open) {
        logResolver(graphQLContext, 'concise', 'TimestampedOhlc.open', 'missing open')
        return undefined
      }
      return open
    },

    /**
     * Resolve TimestampedOhlc.high field
     * Returns high Amount (validation handled by Amount resolver)
     * Schema: high: Amount! (required)
     */
    high: (
      parent: Maybe<ResolversParentTypes['TimestampedOhlc']>,
      graphQLContext: GraphQLContext,
    ): Maybe<ResolversParentTypes['Amount']> => {
      if (!parent) {
        logResolver(graphQLContext, 'concise', 'TimestampedOhlc.high', 'missing parent')
        return undefined
      }
      const high = parent.high as Maybe<ResolversParentTypes['Amount']>
      if (!high) {
        logResolver(graphQLContext, 'concise', 'TimestampedOhlc.high', 'missing high')
        return undefined
      }
      return high
    },

    /**
     * Resolve TimestampedOhlc.low field
     * Returns low Amount (validation handled by Amount resolver)
     * Schema: low: Amount! (required)
     */
    low: (
      parent: Maybe<ResolversParentTypes['TimestampedOhlc']>,
      graphQLContext: GraphQLContext,
    ): Maybe<ResolversParentTypes['Amount']> => {
      if (!parent) {
        logResolver(graphQLContext, 'concise', 'TimestampedOhlc.low', 'missing parent')
        return undefined
      }
      const low = parent.low as Maybe<ResolversParentTypes['Amount']>
      if (!low) {
        logResolver(graphQLContext, 'concise', 'TimestampedOhlc.low', 'missing low')
        return undefined
      }
      return parent.low as Maybe<ResolversParentTypes['Amount']>
    },

    /**
     * Resolve TimestampedOhlc.close field
     * Returns close Amount (validation handled by Amount resolver)
     * Schema: close: Amount! (required)
     */
    close: (
      parent: Maybe<ResolversParentTypes['TimestampedOhlc']>,
      graphQLContext: GraphQLContext,
    ): Maybe<ResolversParentTypes['Amount']> => {
      if (!parent) {
        logResolver(graphQLContext, 'concise', 'TimestampedOhlc.close', 'missing parent')
        return undefined
      }
      const close = parent.close as Maybe<ResolversParentTypes['Amount']>
      if (!close) {
        logResolver(graphQLContext, 'concise', 'TimestampedOhlc.close', 'missing close')
        return undefined
      }
      return close
    },
  },

  PriceHighLow: {
    /**
     * Resolve PriceHighLow.id field
     * Generate a unique ID based on high and low values
     */
    id: (parent: Maybe<PriceHighLowDataSource>, graphQLContext: GraphQLContext) => {
      if (!parent) {
        logResolver(graphQLContext, 'concise', 'PriceHighLow.id', 'missing parent')
        return undefined
      }
      if (parent.id !== null && parent.id !== undefined) {
        logResolver(graphQLContext, 'debug', 'PriceHighLow.id', 'using existing id', {
          id: parent.id,
        })
        return parent.id
      }
      const high = parent.high?.value
      const low = parent.low?.value
      const currency = parent.high?.currency || parent.low?.currency || CurrencyEnum.Usd
      const id = `price_high_low_${currency as CurrencyType}_${high}_${low}`
      logResolver(graphQLContext, 'debug', 'PriceHighLow.id', 'generated id', { id })
      return id
    },

    /**
     * Resolve PriceHighLow.value field
     * Calculate average of high and low, or return high if low is not available
     * Upstream Maybe<number> = number | undefined (invalid → undefined)
     */
    value: async (
      parent: Maybe<PriceHighLowDataSource>,
      graphQLContext: GraphQLContext,
    ): Promise<Maybe<number>> => {
      if (!parent) {
        logResolver(graphQLContext, 'concise', 'PriceHighLow.value', 'missing parent')
        return undefined
      }
      const high = parent.high?.value
      const low = parent.low?.value

      const isValidNumberLocal = (val: unknown): val is number => {
        return typeof val === 'number' && !isNaN(val) && isFinite(val)
      }

      if (!isValidNumberLocal(high) || !isValidNumberLocal(low)) {
        logResolver(graphQLContext, 'concise', 'PriceHighLow.value', 'invalid values')
        return undefined
      }
      const average = (high + low) / 2
      if (!isValidNumberLocal(average)) {
        logResolver(graphQLContext, 'concise', 'PriceHighLow.value', 'invalid average')
        return undefined
      }
      return average
    },

    /**
     * Resolve PriceHighLow.high field
     * Returns high Amount (validation handled by Amount resolver)
     * Schema: high: Amount (optional)
     */
    high: (
      parent: Maybe<PriceHighLowDataSource>,
      graphQLContext: GraphQLContext,
    ): Maybe<ResolversParentTypes['Amount']> => {
      if (!parent) {
        logResolver(graphQLContext, 'concise', 'PriceHighLow.high', 'missing parent')
        return undefined
      }
      const high = parent.high as Maybe<ResolversParentTypes['Amount']>
      if (!high) {
        logResolver(graphQLContext, 'concise', 'PriceHighLow.high', 'missing high')
        return undefined
      }
      return high
    },

    /**
     * Resolve PriceHighLow.low field
     * Returns low Amount (validation handled by Amount resolver)
     * Schema: low: Amount (optional)
     */
    low: (
      parent: Maybe<PriceHighLowDataSource>,
      graphQLContext: GraphQLContext,
    ): Maybe<ResolversParentTypes['Amount']> => {
      if (!parent) {
        logResolver(graphQLContext, 'concise', 'PriceHighLow.low', 'missing parent')
        return undefined
      }
      const low = parent.low as Maybe<ResolversParentTypes['Amount']>
      if (!low) {
        logResolver(graphQLContext, 'concise', 'PriceHighLow.low', 'missing low')
        return undefined
      }
      return parent.low as Maybe<ResolversParentTypes['Amount']>
    },
  },

  // Use FeeDataResolvers from FeeDataResolver.ts for proper validation
  FeeData: FeeDataResolvers.FeeData,
}
