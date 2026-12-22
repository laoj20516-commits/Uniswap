/**
 * TokenProject Service
 *
 * Fetches token project information (logo, description, homepage, twitter, etc.)
 * from local data sources only (localTokens.json, unifiedDataSource.json, tokenlist.json).
 *
 * ✅ 仅使用本地数据源，不调用外部 API
 * Only uses local data sources, no external API calls
 *
 * @see {@link ./localDataService.ts} 列表/合并 token 源 = 元数据为主；行情见 tokenMarketService + historical*.json
 */

import type { Maybe } from '../../constants/chainAddresses.js'
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'
import { getTokenProject } from '../../utils/getTokenProject.js'
import { getLogger } from '../../utils/logger.js'
import { resolveClientLogoUrl } from '../../utils/logoUrl.js'
import { getChainId } from '../client.js'
import { CacheKeys } from '../utils/CacheKeyBuilder.js'
import { CACHE_TTL, getTTLByKeySync } from '../utils/CacheTTL.js'
import { currencyFromChainAndAddress, isNativeCurrency } from '../utils/currencyResolver.js'
import { AddressValidator, resolveGraphqlChainFromTokenFields } from '../utils/validation.js'
// Import types and Chain enum from frontend generated types (auto-generated from GraphQL schema)
import { Chain } from '../../types/chain.js'
import {
  GraphQLTypename,
  SafetyLevel as SafetyLevelEnum,
  TokenStandard,
} from '../../types/graphql.js'
// ✅ 完全基于 GraphQL Schema 的类型定义
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
// Import data source types from dataSource.types.ts (仅用于内部数据处理)
// These include: data source structures, external API types (CoinGecko), etc.
import type {
  Image,
  LocalTokenDataSource,
  SafetyLevel,
  TokenReference,
} from '../../types/dataSource.types.js'
import type { TokenProject as TokenProjectFromUtility } from '../../utils/getTokenProject.js'
import { toGraphQLMaybeString, toGraphQLTokenParentAddress } from '../utils/graphqlMaybe.js'
import {
  applyGraphQLNativeDisplayToToken,
  finalizeGraphQLTokenParent,
  getGraphQLNativeTokenDisplay,
  resolveGraphQLNativeTokenInput,
} from './graphqlNativeTokenDisplay.js'

// ✅ 使用 GraphQL schema 的 TokenProject 类型作为基础
type GraphQLTokenProject = ResolversParentTypes['TokenProject']

/**
 * Upstream GraphQL Maybe<T> = T | undefined (not null).
 * Normalize boundary nulls when building GraphQL-shaped project data.
 */
function toMaybe<T>(value: T | null | undefined): T | undefined {
  return value ?? undefined
}

function completeTokenProjectData(partial: Partial<TokenProjectData>): TokenProjectData {
  return {
    id: partial.id ?? '',
    name: partial.name,
    logo: partial.logo,
    description: partial.description,
    homepageUrl: partial.homepageUrl,
    twitterName: partial.twitterName,
    isSpam: partial.isSpam ?? false,
    safetyLevel:
      (partial.safetyLevel as GraphQLTokenProject['safetyLevel'] | undefined) ??
      SafetyLevelEnum.Verified,
    spamCode: partial.spamCode,
    tokens: partial.tokens ?? [],
  }
}

/** Native gas-asset projects must expose ETH/POL/… (not wrapped contract) in nested tokens. */
function ensureNativeTokenInProjectData(
  chain: Chain,
  projectData: Partial<TokenProjectData>,
): TokenProjectData {
  const display = getGraphQLNativeTokenDisplay(chain)
  if (!display) {
    return completeTokenProjectData(projectData)
  }
  const nativeToken = finalizeGraphQLTokenParent(chain, {
    id: `${chain}:${display.lookupAddress}`,
    chain,
    address: display.schemaAddress,
    symbol: display.symbol,
    name: display.name,
    standard: TokenStandard.Native,
    decimals: 18,
    __typename: GraphQLTypename.Token,
  })
  const tokens = projectData.tokens ?? []
  const mapped = tokens.map((token) => {
    if (
      token &&
      resolveGraphQLNativeTokenInput(chain, token.address ?? undefined, token.standard ?? undefined)
    ) {
      return applyGraphQLNativeDisplayToToken(chain, token)
    }
    return token
  })
  const hasNative = mapped.some(
    (token) =>
      token &&
      resolveGraphQLNativeTokenInput(
        chain,
        token.address ?? undefined,
        token.standard ?? undefined,
      ),
  )
  return completeTokenProjectData({
    ...projectData,
    tokens: hasNative ? mapped : [nativeToken, ...mapped],
  })
}

export type TokenProjectLogo = { url: string } | null

export type TokenProjectDataFromUtility = Omit<
  TokenProjectFromUtility,
  'logo' | 'safetyLevel' | 'isSpam'
> & {
  logo: TokenProjectLogo | null
  safetyLevel: SafetyLevel
  isSpam: boolean
}

export type TokenProjectDataFromService = Omit<
  TokenProjectData,
  | 'id'
  | 'name'
  | 'logo'
  | 'description'
  | 'homepageUrl'
  | 'twitterName'
  | 'isSpam'
  | 'safetyLevel'
  | 'spamCode'
  | 'tokens'
> & {
  id: string
  name: string | undefined
  logo: TokenProjectLogo | undefined
  description: string | undefined
  homepageUrl: string | undefined
  twitterName: string | undefined
  isSpam: boolean
  safetyLevel: SafetyLevel
  spamCode?: number | string | undefined
  tokens?: TokenReference[] | undefined
}
/**
 * Convert SafetyLevel - validates and returns a valid SafetyLevel value
 * SafetyLevel in dataSource.types.ts is already a string type, so this is mainly for validation
 */
function convertSafetyLevelForTokenProject(safetyLevel?: SafetyLevel): SafetyLevel {
  const validLevels: SafetyLevel[] = ['VERIFIED', 'MEDIUM_WARNING', 'STRONG_WARNING', 'BLOCKED']
  return safetyLevel && validLevels.includes(safetyLevel) ? safetyLevel : 'VERIFIED'
}

// Lazy import to avoid circular dependencies
let getLocalTokenForLookup:
  | ((chain: Chain, address?: Maybe<string>) => LocalTokenDataSource | null)
  | null = null
async function getLocalTokenLazy(
  chain: Chain,
  address?: Maybe<string>,
): Promise<LocalTokenDataSource | null> {
  if (!getLocalTokenForLookup) {
    const { getLocalTokenForLookup: fn } = await import('./localDataService.js')
    getLocalTokenForLookup = fn
  }
  return getLocalTokenForLookup(chain, address)
}

// Chain to CoinGecko platform ID mapping
// Using Chain enum values (strings) from frontend generated types

const projectCache = new Map<string, { data: TokenProjectData; timestamp: number }>()

// Note: isNativeTokenAddress is now imported from validation.ts for unified handling

/**
 * Create Image object from URL. Bare symbols (e.g. `ETH`) are rejected.
 */
function createImageFromUrl(url: string, address: string): Image | null {
  const resolved = resolveClientLogoUrl(url)
  if (!resolved) {
    return null
  }
  return {
    id: `${address.toLowerCase()}-logo`,
    url: resolved,
    __typename: GraphQLTypename.Image,
  }
}

/**
 * ✅ Token Project Data - Service layer return type
 *
 * 完全基于 GraphQL schema: type TokenProject
 * 确保与 GraphQL schema 完全匹配，不创建私有类型
 */
export type TokenProjectData = {
  /** Project identifier (required, matches GraphQL schema: id: ID!) */
  id: string
  /** Project name (matches GraphQL schema: name: String) */
  name: GraphQLTokenProject['name']
  /** Project logo (matches GraphQL schema: logo: Image) */
  logo: GraphQLTokenProject['logo']
  /** Project description (matches GraphQL schema: description: String) */
  description: GraphQLTokenProject['description']
  /** Project homepage URL (matches GraphQL schema: homepageUrl: String) */
  homepageUrl: GraphQLTokenProject['homepageUrl']
  /** Twitter username (matches GraphQL schema: twitterName: String) */
  twitterName: GraphQLTokenProject['twitterName']
  /** Is spam token (matches GraphQL schema: isSpam: Boolean) */
  isSpam: GraphQLTokenProject['isSpam']
  /** Safety level (matches GraphQL schema: safetyLevel: SafetyLevel) */
  safetyLevel: GraphQLTokenProject['safetyLevel']
  /** Spam code (matches GraphQL schema: spamCode: Int) */
  spamCode: GraphQLTokenProject['spamCode']
  /** Project tokens (matches GraphQL schema: tokens: [Token!]!) */
  tokens?: GraphQLTokenProject['tokens']
}

/**
 * Local project data structure (from localTokens.json)
 *
 * ✅ 基于 GraphQL schema 的 TokenProject 类型，但允许额外的字段和 null 值用于解析灵活性
 * 注意：本地数据源可能包含 null 值，需要在转换为 GraphQL 类型时处理
 */
type LocalProjectData = {
  id?: string | null
  name?: string | null | undefined
  logo?: GraphQLTokenProject['logo'] | null
  description?: string | null | undefined
  homepageUrl?: string | null | undefined
  twitterName?: string | null | undefined
  isSpam?: boolean | null | undefined
  safetyLevel?: SafetyLevel | null | undefined // 使用 dataSource.types.ts 的 SafetyLevel，允许 null
  spamCode?: number | null | undefined
  tokens?: TokenReference[] | unknown[]
  /** Logo URI for backward compatibility (TokenProject has logoURI but also supports logo) */
  logoURI?: string | null
  /** Allow additional properties for flexibility */
  [key: string]: unknown
}

/**
 * Parse project ID to extract chain and address information
 *
 * Supports multiple project ID formats:
 * 1. "CHAIN:ADDRESS" (standard format, e.g., "ETHEREUM:0x...")
 * 2. "chainId:address" (numeric chainId, e.g., "1:0x...")
 * 3. Simple project ID (e.g., "mkr", "eth", "btc")
 * 4. Just an address (fallback, requires chain from context)
 *
 * @param projectId - The project ID to parse
 * @param fallbackChain - Optional chain to use if project ID is just an address
 * @param fallbackTokens - Optional tokens array to infer chain from
 * @returns Object with chain, address, isSimpleProjectId flag, and chainStr (raw chain string), or null if cannot parse
 */
export function parseProjectId(
  projectId: string,
  fallbackChain?: Chain,
  fallbackTokens?: Array<{ chain?: Chain }>,
): {
  chain: Chain | undefined
  address: string | undefined
  isSimpleProjectId: boolean
  chainStr: string | undefined // Raw chain string (may be chainId as string)
} | null {
  if (!projectId || typeof projectId !== 'string') {
    return null
  }

  // Check if this is a simple project ID (like "mkr", "eth", "btc")
  // Simple project IDs are short strings that don't look like addresses
  const isSimpleProjectId =
    !projectId.includes(':') &&
    projectId.length < 20 &&
    !/^0x[a-fA-F0-9]{40}$/.test(projectId) && // Not an Ethereum address
    !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(projectId) // Not a Solana address

  if (projectId.includes(':')) {
    // Format: "CHAIN:ADDRESS", "chainId:address", or "layer3:CHAIN:ADDRESS" (strip layer3 prefix)
    const parts = projectId.split(':')
    if (parts.length >= 2) {
      let rawChainStr = parts[0]
      let address = parts.slice(1).join(':')
      // Handle "layer3:CHAIN:ADDRESS" so chain/address resolve correctly (layer3 is cache layer prefix, not a chain)
      if (parts.length >= 3 && rawChainStr?.toLowerCase() === 'layer3') {
        rawChainStr = parts[1]
        address = parts.slice(2).join(':')
      }
      return {
        chain: resolveGraphqlChainFromTokenFields(rawChainStr) ?? undefined,
        address,
        isSimpleProjectId: false,
        chainStr: rawChainStr, // Keep raw string for chainId mapping fallback
      }
    }
  } else if (isSimpleProjectId) {
    // This is a simple project ID like "mkr", "eth", etc.
    return {
      chain: undefined,
      address: undefined,
      isSimpleProjectId: true,
      chainStr: undefined,
    }
  } else {
    // Just an address, try to infer chain from fallback
    const inferredChain =
      fallbackChain ||
      (fallbackTokens && fallbackTokens.length > 0 && fallbackTokens[0]?.chain
        ? fallbackTokens[0].chain
        : undefined)

    return {
      chain: inferredChain as Chain | undefined,
      address: projectId,
      isSimpleProjectId: false,
      chainStr: inferredChain as string | undefined,
    }
  }

  return null
}

/**
 * Normalize local project data to TokenProjectData format
 *
 * Maps actual localTokens.json structure to TokenProjectData:
 * - project.id -> id (or generate "CHAIN:ADDRESS")
 * - project.name -> name
 * - project.logoURI -> logo.url
 * - project.description -> description
 * - project.homepageUrl -> homepageUrl
 * - project.twitterName -> twitterName
 * - project.safetyLevel -> safetyLevel
 * - project.isSpam -> isSpam
 * - project.spamCode -> spamCode
 * - project.tokens -> tokens
 */
function normalizeLocalProjectData(
  localProject: LocalProjectData,
  chain: Chain,
  address: string,
): Partial<TokenProjectData> {
  const lowerAddress = address.toLowerCase()

  // Generate project ID: use existing id if it contains ':' (CHAIN:ADDRESS format),
  // otherwise use as-is (e.g., "eth") or generate "CHAIN:ADDRESS" format
  const projectId =
    localProject.id && typeof localProject.id === 'string' && localProject.id.includes(':')
      ? localProject.id
      : localProject.id || `${chain}:${lowerAddress}`

  // Normalize logo - use logoURI directly (this is the actual field name in localTokens.json)
  const logo: Image | null = localProject.logoURI
    ? createImageFromUrl(localProject.logoURI, lowerAddress)
    : null

  // ✅ 提取所有字段，转换为 GraphQL schema 类型（将 null 转换为 undefined）
  return {
    id: projectId as string,
    name: toMaybe(localProject.name as string | undefined),
    logo: toMaybe(logo),
    description: toMaybe(localProject.description as string | undefined),
    homepageUrl: toMaybe(localProject.homepageUrl as string | undefined),
    twitterName: toMaybe(localProject.twitterName as string | undefined),
    isSpam: (localProject.isSpam as boolean | undefined) ?? false,
    safetyLevel: convertSafetyLevelForTokenProject(
      (localProject.safetyLevel as SafetyLevel | undefined) || 'VERIFIED',
    ) as GraphQLTokenProject['safetyLevel'],
    spamCode: toMaybe(
      typeof localProject.spamCode === 'number' ? localProject.spamCode : undefined,
    ),
    tokens: (
      (localProject.tokens as
        | Array<Partial<TokenReference> & { address?: string | null }>
        | undefined) || []
    ).map((token) => {
      const tokenChain = (token.chain as Chain | undefined) ?? chain
      const address = toGraphQLTokenParentAddress(token.address)
      const id =
        token.id && typeof token.id === 'string' && token.id.includes(':')
          ? token.id
          : address
          ? `${tokenChain}:${address}`
          : `${tokenChain}:`
      return finalizeGraphQLTokenParent(tokenChain, {
        id,
        chain: tokenChain,
        address,
        symbol: toGraphQLMaybeString(token.symbol),
        name: toGraphQLMaybeString(token.name),
        decimals: token.decimals ?? undefined,
        __typename: GraphQLTypename.Token,
      })
    }) as GraphQLTokenProject['tokens'],
  }
}

/**
 * Get project data from local data source
 * Extracts data from project object, with fallback to token-level fields
 *
 * Actual data structure in localTokens.json:
 * {
 *   "logoURI": "...",  // token-level logo
 *   "project": {
 *     "id": "...",
 *     "name": "...",
 *     "safetyLevel": "...",
 *     "isSpam": false,
 *     "spamCode": null,
 *     "description": "...",
 *     "homepageUrl": "...",
 *     "twitterName": "...",
 *     "logoURI": "...",  // project-level logo (preferred)
 *     "tokens": [...]
 *   }
 * }
 */
async function getLocalProjectData(
  chain: Chain,
  tokenAddress: Maybe<string>,
): Promise<{ data: Partial<TokenProjectData>; resolvedAddress: string } | null> {
  try {
    // ✅ 透传请求参数：null/空 表示原生代币，getLocalToken 在数据层解析
    let localToken = await getLocalTokenLazy(chain, tokenAddress)

    if (!localToken) {
      // ✅ 尝试清除缓存并重新查找（可能缓存过期或数据已更新）
      // Try clearing cache and re-searching (cache may be stale or data updated)
      if (process.env.VERBOSE_LOGS === 'true') {
        try {
          const { clearLocalTokensCache } = await import('./localDataService.js')
          clearLocalTokensCache()
          // Retry once after clearing cache
          const retryToken = await getLocalTokenLazy(chain, tokenAddress)
          if (retryToken) {
            getLogger().debug(
              `TokenProject: Found token after cache clear for ${chain}:${tokenAddress}`,
            )
            localToken = retryToken
          }
        } catch (error) {
          // Silently fail - cache clearing is non-critical
        }
      }

      if (!localToken) {
        return null
      }
    }

    // If project exists, use it directly (this is the primary data source)
    if (localToken.project) {
      // Merge project data with token-level logoURI as fallback
      // Priority: project.logoURI > token.logoURI
      const projectData: LocalProjectData = {
        ...localToken.project,
        // Use project.logoURI if available, otherwise fallback to token.logoURI
        logoURI: localToken.project.logoURI || localToken.logoURI || null,
      }

      // Only log in verbose mode - local data lookups are expected and normal
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug(
          `TokenProject: Found project data in local source for ${chain}:${tokenAddress}`,
          {
            hasProjectLogo: !!localToken.project.logoURI,
            hasTokenLogo: !!localToken.logoURI,
            hasDescription: !!localToken.project.description,
            hasHomepage: !!localToken.project.homepageUrl,
            hasTwitter: !!localToken.project.twitterName,
          },
        )
      }
      return {
        data: normalizeLocalProjectData(
          projectData,
          chain,
          localToken.address ?? tokenAddress ?? '',
        ),
        resolvedAddress: localToken.address ?? tokenAddress ?? '',
      }
    }

    // If no project object, try to construct minimal project data from token-level logoURI
    // Note: LocalTokenDataSource only has logoURI at root level, project fields are in project object
    if (localToken.logoURI) {
      const tokenLevelProject: LocalProjectData = {
        logoURI: localToken.logoURI,
      }
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug(`TokenProject: Found token-level logo for ${chain}:${tokenAddress}`)
      }
      return {
        data: normalizeLocalProjectData(
          tokenLevelProject,
          chain,
          localToken.address ?? tokenAddress ?? '',
        ),
        resolvedAddress: localToken.address ?? tokenAddress ?? '',
      }
    }

    return null
  } catch (error) {
    getLogger().debug(
      `TokenProject: Error reading local project data: ${
        error instanceof Error ? error.message : String(error)
      }`,
    )
    return null
  }
}

// ✅ CoinGecko API 相关函数已移除，仅使用本地数据源
// CoinGecko API related functions removed, only using local data sources

/**
 * Merge project data from local sources with priority:
 * 1. Local data (highest priority for all fields)
 * 2. Token metadata utility (for safetyLevel and isSpam)
 * 3. Token metadata parameter (fallback)
 *
 * ✅ 仅使用本地数据源，不调用外部 API
 * Only uses local data sources, no external API calls
 */
function getProjectData(
  localProjectData: Partial<TokenProjectData> | null,
  tokenProject: TokenProjectFromUtility | null,
  tokenProjectOptions?: {
    totalValueLockedUSD?: string
    volumeUSD?: string
    symbol?: string
    name?: string
  },
): TokenProjectData | null {
  // Priority order for each field:
  // - id: local > default format
  // - name: local > tokenMetadata > tokenProjectOptions > undefined
  // - logo: local > metadata > null
  // - description: local > undefined
  // - homepageUrl: local > undefined
  // - twitterName: local > undefined
  // - isSpam: local > metadata > false
  // - safetyLevel: local > metadata > 'VERIFIED'
  // - spamCode: local > undefined
  // - tokens: local > []

  const chain = localProjectData?.id?.split(':')[0] || 'UNKNOWN'
  const address = localProjectData?.id?.split(':')[1] || ''
  const defaultId = `${chain}:${address || ''}`.toLowerCase()

  // Merge logo with priority: local > metadata
  let finalLogo: ResolversParentTypes['Image'] | null = null
  if (localProjectData?.logo?.url) {
    finalLogo = localProjectData.logo
  } else if (tokenProject?.logo) {
    finalLogo = createImageFromUrl((tokenProject.logo.url || '') as string, address || '')
  }

  return completeTokenProjectData({
    id: localProjectData?.id || defaultId,
    name: toMaybe(localProjectData?.name ?? tokenProjectOptions?.name),
    logo: toMaybe(finalLogo),
    description: toMaybe(localProjectData?.description),
    homepageUrl: toMaybe(localProjectData?.homepageUrl),
    twitterName: toMaybe(localProjectData?.twitterName),
    isSpam:
      localProjectData?.isSpam !== undefined
        ? localProjectData.isSpam
        : tokenProject?.isSpam ?? false,
    safetyLevel: convertSafetyLevelForTokenProject(
      localProjectData?.safetyLevel ||
        (tokenProject?.safetyLevel as SafetyLevel | undefined) ||
        'VERIFIED',
    ) as GraphQLTokenProject['safetyLevel'],
    spamCode: toMaybe(localProjectData?.spamCode),
    tokens: localProjectData?.tokens || [],
  })
}

/**
 * Get token project data with caching and fallback strategy
 *
 * ✅ 仅使用本地数据源，不调用外部 API
 * Only uses local data sources, no external API calls
 *
 * Data sources priority:
 * 1. Cache (if available and not expired)
 * 2. Local data source (localTokens.json, unifiedDataSource.json, tokenlist.json)
 * 3. Token metadata utility (for safetyLevel and isSpam)
 * 4. Minimal fallback data
 *
 * Data merging: Local data takes precedence, token metadata fills in missing fields
 */
export async function getTokenProjectData(
  chain: Chain,
  tokenAddress: Maybe<string>,
  tokenProjectOptions?: {
    totalValueLockedUSD?: string
    volumeUSD?: string
    symbol?: string
    name?: string
  },
): Promise<TokenProjectData | null> {
  // 透传实际请求参数：缓存键用 tokenAddress 原样传给 CacheKeyBuilder，不在此处转换
  const addressForCacheKey: string | undefined =
    tokenAddress == null || tokenAddress === ''
      ? tokenAddress === ''
        ? ''
        : undefined
      : AddressValidator.isSolana(chain)
      ? String(tokenAddress).trim()
      : String(tokenAddress).toLowerCase()
  const cacheKey = CacheKeys.tokenProject({ chain, address: addressForCacheKey })

  // Check cache with appropriate TTL based on token type（TTL 与 timestamp 均为毫秒，统一单位比较）
  const cached = projectCache.get(cacheKey)
  // 原生请求（null/空/占位符）用 24h，普通代币用 1h。先解析为 Currency，再按 isNativeCurrency 精准分支。
  const currency = currencyFromChainAndAddress(chain, tokenAddress ?? undefined)
  const isNativeRequest =
    tokenAddress == null || tokenAddress === '' || (currency !== null && isNativeCurrency(currency))
  const cacheTTLMs = isNativeRequest
    ? CACHE_TTL.NATIVE_TOKEN_PROJECT
    : getTTLByKeySync(CacheKeys.tokenProject({ chain, address: '0x123...' }))

  if (cached) {
    const ageMs = getCurrentTimestamp() - cached.timestamp
    if (ageMs < cacheTTLMs) {
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug(
          `TokenProject: Cache HIT (fresh) for ${cacheKey}${
            isNativeRequest ? ' (native token, long-term cache)' : ''
          }`,
        )
      }
      return cached.data
    }
    if (process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug(
        `TokenProject: Cache exists but stale (age: ${Math.round(
          ageMs / 1000,
        )}s) for ${cacheKey}, will use as fallback if API fails`,
      )
    }
  }

  try {
    // 1. 透传 tokenAddress，数据层解析 null/空/原生
    const localProjectResult = await getLocalProjectData(chain, tokenAddress)
    const localProjectData = localProjectResult?.data ?? null
    const refAddress = localProjectResult?.resolvedAddress ?? (tokenAddress || '')

    // 2. Get metadata from existing utility (includes logo, safetyLevel, isSpam)
    const chainId = getChainId(chain)
    const tokenProject = await getTokenProject(chainId, refAddress, {
      totalValueLockedUSD: tokenProjectOptions?.totalValueLockedUSD,
      volumeUSD: tokenProjectOptions?.volumeUSD,
    })

    // ✅ 仅使用本地数据源，不调用外部 API
    // Only use local data sources, no external API calls
    if (!localProjectData) {
      // No local data - log for debugging
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug(`TokenProject: No local data for ${cacheKey}`)
      }
    } else {
      // Local data exists
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug(`TokenProject: Using local data for ${cacheKey}`)
      }
    }

    // 3. Merge data from local sources with priority
    const projectData = getProjectData(localProjectData, tokenProject, tokenProjectOptions)
    if (!projectData) {
      return null
    }
    const normalizedProjectData = isNativeRequest
      ? ensureNativeTokenInProjectData(chain, projectData)
      : projectData
    // Cache the result
    projectCache.set(cacheKey, {
      data: normalizedProjectData,
      timestamp: getCurrentTimestamp(),
    })

    const dataSource = localProjectData ? 'local' : 'project'
    // Only log in verbose mode - successful fetches are expected and normal
    if (process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug(
        `TokenProject: Fetched and cached data for ${cacheKey} (source: ${dataSource})`,
      )
    }
    return normalizedProjectData
  } catch (error) {
    const staleTTLMs = getTTLByKeySync(CacheKeys.tokenProject({ chain, address: '0x123...' })) * 6 // 允许使用 6 倍 TTL 内的过期缓存作为 fallback
    if (cached && getCurrentTimestamp() - cached.timestamp <= staleTTLMs) {
      if (process.env.VERBOSE_LOGS === 'true') {
        const ageMs = getCurrentTimestamp() - cached.timestamp
        getLogger().debug(
          `TokenProject: Error fetching project data, using stale cache for ${cacheKey} (age: ${Math.round(
            ageMs / 1000,
          )}s)`,
        )
      }
      return cached.data
    }

    getLogger().error(`TokenProject: Error fetching project data for ${cacheKey}:`, error)

    // Try to return local data as fallback even if other sources failed
    try {
      const fallbackResult = await getLocalProjectData(chain, tokenAddress)
      if (fallbackResult) {
        if (process.env.VERBOSE_LOGS === 'true') {
          getLogger().debug(`TokenProject: Using local data as fallback for ${cacheKey}`)
        }
        return getProjectData(fallbackResult.data, null, tokenProjectOptions)
      }
    } catch {
      // Only log in verbose mode - fallback failures are expected in some cases
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug(`TokenProject: Local data fallback also failed for ${cacheKey}`)
      }
    }

    // ✅ 返回最小数据作为最后手段，转换为 GraphQL schema 类型
    return {
      id: `${chain}:${addressForCacheKey || tokenAddress || ''}`,
      name: toMaybe(tokenProjectOptions?.name),
      logo: undefined,
      description: undefined,
      homepageUrl: undefined,
      twitterName: undefined,
      isSpam: false,
      safetyLevel: 'VERIFIED' as GraphQLTokenProject['safetyLevel'],
      spamCode: undefined,
      tokens: [],
    }
  }
}

/**
 * Batch get multiple token project data
 *
 * ExploreStats / ConnectRPC 可能传入 100+ 合约：下方按 batch 调用 getTokenProjectData 已限流。
 * 不再对大批量调用 prefetchTokenData：prefetch 内部会对每个 token 并行挂 getTokenProjectData +
 * getTokenMarketData，200 token ≈ 400 路并发，易拖死 Node / 长时间停在 getExploreStats 日志之后。
 */
export async function getMultipleTokenProjectData(
  tokens: Array<{
    chain: Chain
    address: string
    metadata?: { totalValueLockedUSD?: string; volumeUSD?: string; symbol?: string; name?: string }
  }>,
): Promise<Map<string, TokenProjectData | null>> {
  const results = new Map<string, TokenProjectData | null>()

  // Fetch in parallel with optimized concurrency limit
  const batchSize = tokens.length > 50 ? 50 : Math.max(10, Math.ceil(tokens.length / 5))
  for (let i = 0; i < tokens.length; i += batchSize) {
    const batch = tokens.slice(i, i + batchSize)
    const promises = batch.map(async (token) => {
      const data = await getTokenProjectData(token.chain, token.address, token.metadata)
      results.set(`${token.chain}:${token.address.toLowerCase()}`, data)
    })
    await Promise.all(promises)
  }

  return results
}

/**
 * Clear expired cache entries
 * projectCache 使用 CacheKeys.tokenProject 格式的键（tokenProject:chain:address），可直接传 getTTLByKeySync
 */
export function cleanupProjectCache(): void {
  const now = getCurrentTimestamp()
  for (const [key, value] of projectCache.entries()) {
    const ttlMs = getTTLByKeySync(key)
    if (now - value.timestamp > ttlMs) {
      projectCache.delete(key)
    }
  }
}

// TokenProject 清理策略已统一由 CacheCleanupManager 管理：
// 在 initializeDefaultCleanupStrategies() 中通过 tokenServiceInternalCaches 合并策略注册并启动。
