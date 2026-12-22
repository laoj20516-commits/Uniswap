/**
 * GraphQL 子图客户端（Apollo Client）
 *
 * 与 server.ts 一致：可覆盖配置可从请求获取。
 * - 请求级超时：由 server 从 variables.subgraphQueryTimeout 解析并写入 context.subgraphQueryTimeout，
 *   resolvers 调用 createChainApolloClient(chain, protocolVersion, { queryTimeout: context.subgraphQueryTimeout }) 即可生效。
 * - 未传时使用 graphQLConfig（环境变量 SUBGRAPH_QUERY_TIMEOUT 等）。
 * - HTTP 响应中的 `errors: []` 会在 link 层剥离，避免与「无 errors 字段」混用时的 truthy 陷阱。
 */
import {
  ApolloClient,
  ApolloLink,
  createHttpLink,
  InMemoryCache,
  NormalizedCacheObject,
} from '@apollo/client/core/index.js'
import { loadDevMessages, loadErrorMessages } from '@apollo/client/dev/index.js'
import { setContext } from '@apollo/client/link/context/index.js'
import { graphQLConfig, SUBGRAPH_URLS } from '../config/graphql.js'
import { getLogger } from '../utils/logger.js'
import type { ChainApolloClientOptions } from './chainApolloClientOptionsFromContext.js'

// Apollo 3.8+ 默认不把完整错误文案打进包体，终端只显示 go.apollo.dev 链接；开发时加载完整信息便于排查子图/JSON 解析问题
if (process.env.NODE_ENV !== 'production') {
  loadDevMessages()
  loadErrorMessages()
}
// Import ChainId enum to avoid circular dependency
import { ChainId } from '../types/tradingApi.js'
// Import Chain enum from re-export file to ensure runtime availability
import { Chain } from '../types/chain.js'
import { ProtocolVersion, ProtocolVersion as ProtocolVersionEnum } from '../types/graphql.js'
// ✅ chainId / Chain 映射与 getChainId 统一使用 chainAddresses（单一数据源），client 仅再导出
import {
  ALL_CHAIN_IDS,
  CHAIN_ID_TO_CHAIN,
  CHAIN_TO_CHAIN_ID,
  getChainId,
  MAINNET_CHAIN_ID,
} from '../constants/chainAddresses.js'

/**
 * Check if chain ID is valid (exists in chainAddresses mapping and matches the chain)
 */
function isValidChainId(chainId: number, chain?: Chain): boolean {
  // 与 CHAIN_ID_TO_CHAIN 对齐的链（含 X Layer 196、Goerli、Arbitrum Sepolia 等）即使不在前端 Universe ALL_CHAIN_IDS 也视为合法
  if (chainId in CHAIN_ID_TO_CHAIN) {
    // fall through to optional chain consistency check below
  } else {
    const validChainIds = ALL_CHAIN_IDS as readonly number[]
    if (!validChainIds.includes(chainId)) {
      return false
    }
  }

  if (chain) {
    try {
      if (getChainId(chain) !== chainId) {
        return false
      }
    } catch {
      return false
    }
  }

  return true
}

/**
 * Check if a chain is a testnet based on the Chain enum name
 * Testnet chains typically have names containing: GOERLI, SEPOLIA, TESTNET
 */
export function isTestnetChain(chain: Chain): boolean {
  const chainUpper = chain.toUpperCase()
  return (
    chainUpper.includes('GOERLI') ||
    chainUpper.includes('SEPOLIA') ||
    chainUpper.includes('TESTNET')
  )
}

/**
 * Check if a chain ID corresponds to a testnet
 * This function finds the chain by ID first, then checks if it's a testnet
 */
export function isTestnetChainId(chainId: number): boolean {
  // Find the chain enum value for this chain ID
  for (const [chain, id] of Object.entries(CHAIN_TO_CHAIN_ID) as Array<[Chain, number]>) {
    if (id === chainId) {
      return isTestnetChain(chain)
    }
  }

  // If chain ID not found in mapping, use heuristics:
  // Common testnet chain IDs: Goerli (5), Sepolia (11155111), Arbitrum Sepolia (421614), Base Sepolia (84532), etc.
  // ✅ 直接使用 ChainId 枚举值，避免循环依赖
  const knownTestnets = [
    5, // EthereumGoerli
    ChainId._11155111, // EthereumSepolia
    421614, // ArbitrumSepolia
    ChainId._84532, // BaseSepolia
    ChainId._1301, // Unichain Sepolia (UNICHAIN_SEPOLIA / ASTROCHAIN_SEPOLIA)
  ]
  if (knownTestnets.includes(chainId)) {
    return true
  }

  // Chains with ID >= 10000 might be testnets, but exclude known mainnets
  // ✅ 直接使用 ChainId 枚举值，避免循环依赖
  const knownMainnets = [
    MAINNET_CHAIN_ID, // Ethereum Mainnet
    ChainId._10, // Optimism
    ChainId._56, // Bnb
    ChainId._137, // Polygon
    ChainId._42161, // Arbitrum
    ChainId._81457, // Blast
    ChainId._7777777, // Zora
    ChainId._324, // Zksync
    ChainId._130, // Unichain
    ChainId._1868, // Soneium
    ChainId._480, // Worldchain
    ChainId._143, // Monad
  ]
  return chainId > ChainId._1301 && !knownMainnets.includes(chainId)
}

/**
 * Configuration for mapping Chain enum to SUBGRAPH_URLS
 *
 * This type-safe mapping structure makes it easy to:
 * - Add new chains without modifying switch statements
 * - Understand the mapping relationship at a glance
 * - Maintain consistency across the codebase
 */
interface ChainSubgraphConfig {
  /** Top-level key in SUBGRAPH_URLS object (e.g., 'ethereum', 'polygon') */
  key: keyof typeof SUBGRAPH_URLS
  /** Second-level key in SUBGRAPH_URLS[key] (e.g., 'mainnet', 'goerli', 'one') */
  subKey?: string
  /** Whether this chain requires a subgraph URL (if false, will fallback if not configured) */
  required: boolean
  /** Optional fallback URL if primary URL is not available */
  fallback?: string
  /** For testnets in testnets.* namespace */
  isTestnetNamespace?: boolean
}

/**
 * Complete mapping of Chain enum to SUBGRAPH_URLS configuration
 *
 * This centralized mapping eliminates hardcoded switch statements
 * and makes it easy to add/modify chain configurations.
 */
// Chain to subgraph configuration mapping (主链 only, 测试网已移除)
// 使用 Partial 类型，因为测试网不在映射中
const CHAIN_TO_SUBGRAPH_CONFIG: Partial<Record<Chain, ChainSubgraphConfig>> = {
  // Ethereum mainnet
  [Chain.Ethereum]: {
    key: 'ethereum',
    subKey: 'mainnet',
    required: true,
  },

  // Polygon
  [Chain.Polygon]: {
    key: 'polygon',
    subKey: 'mainnet',
    required: true,
  },

  // Arbitrum
  [Chain.Arbitrum]: {
    key: 'arbitrum',
    subKey: 'one',
    required: true,
  },

  // Optimism
  [Chain.Optimism]: {
    key: 'optimism',
    subKey: 'mainnet',
    required: true,
  },

  // Base
  [Chain.Base]: {
    key: 'base',
    subKey: 'mainnet',
    required: true,
  },

  // Chains that may not have official subgraphs (check env vars first)
  [Chain.Avalanche]: {
    key: 'avalanche',
    subKey: 'mainnet',
    required: false,
  },
  [Chain.Celo]: {
    key: 'celo',
    subKey: 'mainnet',
    required: false,
  },
  [Chain.Bnb]: {
    key: 'bnb',
    subKey: 'mainnet',
    required: false,
  },
  [Chain.Blast]: {
    key: 'blast',
    subKey: 'mainnet',
    required: false,
  },
  [Chain.Zora]: {
    key: 'zora',
    subKey: 'mainnet',
    required: false,
  },
  [Chain.Zksync]: {
    key: 'zksync',
    subKey: 'mainnet',
    required: false,
  },
  [Chain.Unichain]: {
    key: 'unichain',
    subKey: 'mainnet',
    required: false,
  },
  [Chain.Soneium]: {
    key: 'soneium',
    subKey: 'mainnet',
    required: false,
  },
  [Chain.Worldchain]: {
    key: 'worldchain',
    subKey: 'mainnet',
    required: false,
  },
  [Chain.Monad]: {
    key: 'monad',
    subKey: 'mainnet',
    required: false,
  },
  [Chain.Solana]: {
    key: 'ethereum',
    subKey: 'solana',
    required: false,
    // Solana doesn't use Ethereum subgraphs, but we use this as a fallback
    // for compatibility. Solana-specific queries should be handled separately.
    fallback: SUBGRAPH_URLS.ethereum.mainnet,
  },

  // Unknown/fallback
  [Chain.UnknownChain]: {
    key: 'ethereum',
    subKey: 'mainnet',
    required: false,
  },

  // Unichain Sepolia（chainId 1301）— subgraph via ASTROCHAIN_SEPOLIA_SUBGRAPH_URL
  [Chain.AstrochainSepolia]: {
    key: 'testnets',
    subKey: 'astrochainSepolia',
    required: false,
    isTestnetNamespace: true,
  },
  [Chain.XLayer]: {
    key: 'xlayer',
    subKey: 'mainnet',
    required: false,
  },
  // 其他测试网已移除: EthereumGoerli, EthereumSepolia, ArbitrumSepolia, BaseSepolia, MonadTestnet
}

/**
 * Extract API key from URL if it's already embedded
 * Format: https://gateway.thegraph.com/api/[api-key]/subgraphs/id/[subgraph-id]
 */
function extractApiKeyFromUrl(url: string): string | null {
  const match = url.match(/gateway\.thegraph\.com\/api\/([^/]+)\/subgraphs\//)
  return match ? match[1] : null
}

/**
 * Build subgraph URL with API key for The Graph decentralized network
 * Format: https://gateway.thegraph.com/api/[api-key]/subgraphs/id/[subgraph-id]
 * Or: https://gateway.thegraph.com/api/[api-key]/subgraphs/name/[subgraph-name]
 *
 * This function:
 * 1. Checks if URL already contains an API key (from URL or parameter)
 * 2. If URL already has API key, returns as is
 * 3. If API key is provided as parameter, embeds it in the URL
 * 4. Converts old format URLs to new format with API key
 */
function buildSubgraphUrlWithApiKey(baseUrl: string, apiKey?: string): string {
  // First, check if URL already contains an API key
  const urlApiKey = extractApiKeyFromUrl(baseUrl)
  if (urlApiKey) {
    // URL already has API key embedded, return as is
    return baseUrl
  }

  // If no API key provided and URL doesn't have one, return as is
  if (!apiKey) {
    return baseUrl
  }

  // If URL already contains the provided API key, return as is
  if (baseUrl.includes(`/api/${apiKey}/`)) {
    return baseUrl
  }

  // If URL is in the old format (api.thegraph.com/subgraphs/name/...)
  // Convert to new format with API key
  if (baseUrl.includes('api.thegraph.com/subgraphs/name/')) {
    const subgraphName = baseUrl.replace('https://api.thegraph.com/subgraphs/name/', '')
    return `https://gateway.thegraph.com/api/${apiKey}/subgraphs/name/${subgraphName}`
  }

  // If URL is in the new format but without API key (gateway.thegraph.com/api/subgraphs/id/...)
  // Insert API key
  if (baseUrl.includes('gateway.thegraph.com/api/subgraphs/')) {
    return baseUrl.replace(
      'https://gateway.thegraph.com/api/subgraphs/',
      `https://gateway.thegraph.com/api/${apiKey}/subgraphs/`,
    )
  }

  // If URL already has API key in path (detected by regex), return as is
  if (baseUrl.includes(`gateway.thegraph.com/api/`) && baseUrl.match(/\/api\/[^/]+\/subgraphs\//)) {
    return baseUrl
  }

  // For other formats (localhost, custom endpoints), return as is (may use header-based auth)
  return baseUrl
}

/** Whether the chain has an explicit subgraph mapping (vs default fallback URL). */
export function chainHasConfiguredSubgraph(chain: Chain): boolean {
  return chain in CHAIN_TO_SUBGRAPH_CONFIG
}

/**
 * Get subgraph URL for a specific chain using the centralized mapping
 *
 * This function uses the CHAIN_TO_SUBGRAPH_CONFIG mapping to resolve
 * subgraph URLs, eliminating the need for hardcoded switch statements.
 * For chains without official subgraphs, it checks environment variables first,
 * then falls back to the configured default or Ethereum mainnet.
 */
export function getSubgraphUrlForChain(chain: Chain): string {
  const chainId = getChainId(chain)
  const apiKey = graphQLConfig.THEGRAPH_API_KEY

  // Validate chain ID (with chain parameter for accurate validation)
  if (!isValidChainId(chainId, chain)) {
    getLogger().warn(`Invalid chain ID ${chainId} for chain ${chain}, using default subgraph URL`)
    return (
      graphQLConfig.UNISWAP_V3_SUBGRAPH_URL ||
      buildSubgraphUrlWithApiKey(SUBGRAPH_URLS.ethereum.mainnet, apiKey)
    )
  }

  const config = CHAIN_TO_SUBGRAPH_CONFIG[chain]
  if (!config) {
    getLogger().warn(
      `No subgraph configuration found for chain ${chain}, using default subgraph URL`,
    )
    return (
      graphQLConfig.UNISWAP_V3_SUBGRAPH_URL ||
      buildSubgraphUrlWithApiKey(SUBGRAPH_URLS.ethereum.mainnet, apiKey)
    )
  }

  // Get the subgraph URL from SUBGRAPH_URLS using the mapped keys
  let subgraphUrl: string | undefined

  if (config.isTestnetNamespace && config.subKey) {
    // Handle testnets.* namespace
    const testnets = SUBGRAPH_URLS.testnets as Record<string, string>
    subgraphUrl = testnets[config.subKey]
  } else if (config.subKey) {
    // Handle normal chain.* namespace
    const chainConfig = SUBGRAPH_URLS[config.key]
    if (chainConfig && typeof chainConfig === 'object') {
      subgraphUrl = (chainConfig as Record<string, string | undefined>)[config.subKey]
    }
  }
  // Note: We don't handle direct string URLs as SUBGRAPH_URLS structure doesn't support it

  // If URL found and not empty, build URL with API key if needed
  if (subgraphUrl && subgraphUrl.trim() !== '') {
    return buildSubgraphUrlWithApiKey(subgraphUrl, apiKey)
  }

  // If required but not found, log error and use fallback
  if (config.required) {
    getLogger().error(
      `Required subgraph URL not found for chain ${chain} (${config.key}.${config.subKey}), using fallback`,
    )
    const fallback =
      config.fallback || graphQLConfig.UNISWAP_V3_SUBGRAPH_URL || SUBGRAPH_URLS.ethereum.mainnet
    return buildSubgraphUrlWithApiKey(fallback, apiKey)
  }

  // If optional and not found, use configured fallback or default
  if (config.fallback) {
    getLogger().debug(
      `Optional subgraph URL not configured for ${chain}, using fallback: ${config.fallback}`,
    )
    return buildSubgraphUrlWithApiKey(config.fallback, apiKey)
  }

  // Final fallback: use environment variable if set, otherwise use configured default or Ethereum mainnet
  const fallbackUrl = graphQLConfig.UNISWAP_V3_SUBGRAPH_URL || SUBGRAPH_URLS.ethereum.mainnet
  const finalUrl = buildSubgraphUrlWithApiKey(fallbackUrl, apiKey)

  // Use debug level for fallback URL (this is expected behavior, not an error)
  // Only log once per chain to avoid spam
  // Use a type-safe global state to track logged chains
  const fallbackLogKey = `fallback_subgraph_${chain}`
  type GlobalFallbackLogState = {
    __fallbackSubgraphLogged?: Set<string>
  }
  const globalState = globalThis as GlobalFallbackLogState
  const loggedChains = globalState.__fallbackSubgraphLogged ?? new Set<string>()

  if (!loggedChains.has(fallbackLogKey)) {
    if (isTestnetChainId(chainId)) {
      getLogger().debug(
        `Using fallback subgraph URL for testnet chain ${chain} (chainId: ${chainId}): ${finalUrl}`,
      )
    } else {
      getLogger().debug(
        `Using fallback subgraph URL for chain ${chain} (chainId: ${chainId}): ${finalUrl}. Consider configuring ${chain.toUpperCase()}_SUBGRAPH_URL environment variable.`,
      )
    }
    loggedChains.add(fallbackLogKey)
    globalState.__fallbackSubgraphLogged = loggedChains
  }

  return finalUrl
}

/**
 * Cache for Apollo Clients by chain and protocol version to avoid recreating clients
 */
const apolloClientCache = new Map<string, ApolloClient<NormalizedCacheObject>>()

/**
 * Create authentication link for Apollo Client
 *
 * This function creates an Apollo Link that adds authorization headers when needed.
 * It checks if the API key is already embedded in the URL to avoid duplicate authentication.
 *
 * @param subgraphUrl - The subgraph URL to check for embedded API key
 * @returns Apollo Link with authentication context
 */
function createAuthLink(subgraphUrl: string) {
  return setContext((_, { headers }) => {
    // Check if API key is already embedded in the URL
    const urlHasApiKey = !!extractApiKeyFromUrl(subgraphUrl)
    const token = graphQLConfig.THEGRAPH_API_KEY

    // Only add authorization header if:
    // 1. Token is provided via environment variable, AND
    // 2. API key is NOT already embedded in the URL
    // (If API key is in URL, it's already authenticated)
    const shouldAddAuth = token && !urlHasApiKey

    return {
      headers: {
        ...headers,
        ...(shouldAddAuth && { authorization: `Bearer ${token}` }),
      },
    }
  })
}

/**
 * Create HTTP link for Apollo Client with configurable timeout
 *
 * @param uri - The subgraph URL
 * @param timeout - Query timeout in milliseconds (default: 30000)
 * @returns Apollo HTTP Link
 */
function createHttpLinkWithTimeout(uri: string, timeout: number = 30000) {
  return createHttpLink({
    uri,
    fetchOptions: {
      // Set timeout for subgraph queries (configurable via SUBGRAPH_QUERY_TIMEOUT env var)
      // This prevents queries from hanging indefinitely
      signal: AbortSignal.timeout(timeout),
    },
  })
}

/**
 * 网关/Apollo 有时在「无 GraphQL 错误」时仍返回 `errors: []`。空数组在 JS 中为 truthy，易把
 * `if (!result.errors)` 判错。在进业务代码前去掉空数组，使「无错误」统一为 `errors` 缺失或 undefined。
 */
const stripEmptyGraphQLErrorsLink = new ApolloLink((operation, forward) => {
  if (!forward) {
    throw new Error('stripEmptyGraphQLErrorsLink: forward is missing')
  }
  return forward(operation).map((result) => {
    if (result.errors && result.errors.length === 0) {
      const { errors: _omit, ...rest } = result
      return rest
    }
    return result
  })
})

/**
 * 子图 Schema 中大量 `Query.*` 列表字段会随不同 variables（first/skip/where）整段替换。
 * 不显式声明 merge 时，InMemoryCache 会告警 “Cache data may be lost…”
 *（见 https://go.apollo.dev/c/merging-non-normalized-objects ）。
 * merge: false 表示接受传入结果完全覆盖缓存，符合子图「每次查询独立」的用法。
 *
 * 覆盖范围与 `graphql/queries/*.ts`、protocol 脚本中的根级字段对齐（含 factories、bundles、
 * uniswapDayDatas、swaps、mints、burns、tokenDayDatas、positions 等）。
 */
const SUBGRAPH_QUERY_LIST_FIELDS_WITH_REPLACE_MERGE: readonly string[] = [
  'pools',
  'pairs',
  'factories',
  'bundles',
  'uniswapFactories',
  'uniswapDayDatas',
  'tokens',
  'launchedTokens',
  'poolManagers',
  'dailyPoolSnapshots',
  'swaps',
  'mints',
  'burns',
  'ticks',
  'poolDayDatas',
  'poolHourDatas',
  'pairDayDatas',
  'modifyLiquiditys',
  'positions',
  'tokenDayDatas',
  'chains',
  'didToNonEvmAddresses',
]

const SUBGRAPH_INMEMORY_CACHE = new InMemoryCache({
  typePolicies: {
    Query: {
      fields: Object.fromEntries(
        SUBGRAPH_QUERY_LIST_FIELDS_WITH_REPLACE_MERGE.map((fieldName) => [
          fieldName,
          { merge: false as const },
        ]),
      ),
    },
  },
})

/**
 * Default Apollo Client configuration options
 */
const DEFAULT_APOLLO_CLIENT_OPTIONS = {
  cache: SUBGRAPH_INMEMORY_CACHE,
  defaultOptions: {
    watchQuery: {
      errorPolicy: 'all' as const,
    },
    query: {
      errorPolicy: 'all' as const,
    },
  },
} as const

/**
 * Get subgraph URL for a specific protocol version（与 createChainApolloClient 使用的 URI 一致，供脚本日志等使用）
 */
export function getSubgraphUrlForProtocol(chain: Chain, protocolVersion: ProtocolVersion): string {
  const apiKey = graphQLConfig.THEGRAPH_API_KEY

  // For V2, try chain-specific V2 subgraph first, then fallback to global V2 URL or V3 URL
  if (protocolVersion === ProtocolVersionEnum.V2) {
    // Use the top-level buildSubgraphUrlWithApiKey function defined above

    // Map chain to V2 subgraph key (主链 only, 测试网已移除)
    // 使用 Partial 类型，因为测试网不在映射中
    const chainToV2Key: Partial<Record<Chain, keyof typeof SUBGRAPH_URLS.v2 | null>> = {
      [Chain.Ethereum]: 'ethereum',
      [Chain.Polygon]: 'polygon',
      [Chain.Arbitrum]: 'arbitrum',
      [Chain.Optimism]: null, // No V2 subgraph for Optimism yet
      [Chain.Base]: 'base',
      [Chain.Avalanche]: null, // No V2 subgraph for Avalanche yet
      [Chain.Bnb]: null, // BNB uses BSC
      [Chain.Celo]: null, // No V2 subgraph for Celo yet
      [Chain.Blast]: null, // No V2 subgraph for Blast yet
      [Chain.Zora]: null, // No V2 subgraph for Zora yet
      [Chain.Zksync]: null, // No V2 subgraph for ZkSync yet
      [Chain.Unichain]: 'unichain',
      [Chain.Soneium]: null, // No V2 subgraph for Soneium yet
      [Chain.Worldchain]: null, // No V2 subgraph for Worldchain yet
      [Chain.Solana]: null,
      [Chain.UnknownChain]: null,
      // 测试网已移除: EthereumGoerli, EthereumSepolia, ArbitrumSepolia, BaseSepolia, AstrochainSepolia, MonadTestnet
    }

    // Handle BNB chain mapping (BSC uses 'bsc' key in SUBGRAPH_URLS.v2)
    // Note: In Chain enum, BSC is represented as 'BNB', so we check for 'BNB' and use 'bsc' key
    if (chain === Chain.Bnb) {
      const v2Key = 'bsc' as keyof typeof SUBGRAPH_URLS.v2
      if (SUBGRAPH_URLS.v2[v2Key]) {
        return buildSubgraphUrlWithApiKey(SUBGRAPH_URLS.v2[v2Key], apiKey)
      }
    }

    const v2Key = chainToV2Key[chain]
    if (v2Key && SUBGRAPH_URLS.v2[v2Key]) {
      // Use chain-specific V2 subgraph
      return buildSubgraphUrlWithApiKey(SUBGRAPH_URLS.v2[v2Key], apiKey)
    }

    // Fallback to global V2 URL if configured
    if (graphQLConfig.UNISWAP_V2_SUBGRAPH_URL) {
      return graphQLConfig.UNISWAP_V2_SUBGRAPH_URL
    }

    // Final fallback: use Ethereum V2 subgraph
    if (SUBGRAPH_URLS.v2.ethereum) {
      return buildSubgraphUrlWithApiKey(SUBGRAPH_URLS.v2.ethereum, apiKey)
    }

    // Last resort: fallback to V3 URL
    return getSubgraphUrlForChain(chain)
  }

  // For V4, try chain-specific V4 subgraph first, then fallback to global V4 URL or V3 URL
  if (protocolVersion === ProtocolVersionEnum.V4) {
    // Use the top-level buildSubgraphUrlWithApiKey function defined above

    // Map chain to V4 subgraph key (主链 only, 测试网已移除)
    // 使用 Partial 类型，因为测试网不在映射中
    const chainToV4Key: Partial<Record<Chain, keyof typeof SUBGRAPH_URLS.v4 | null>> = {
      [Chain.Ethereum]: 'ethereum',
      [Chain.Polygon]: 'polygon',
      [Chain.Arbitrum]: 'arbitrum',
      [Chain.Optimism]: 'optimism',
      [Chain.Base]: 'base',
      [Chain.Avalanche]: 'avalanche',
      [Chain.Bnb]: 'bnb',
      [Chain.Celo]: null, // No V4 subgraph for Celo yet
      [Chain.Blast]: 'blast',
      [Chain.Zora]: null, // No V4 subgraph for Zora yet
      [Chain.Zksync]: null, // No V4 subgraph for ZkSync yet
      [Chain.Unichain]: 'unichain',
      [Chain.Soneium]: null, // No V4 subgraph for Soneium yet
      [Chain.Worldchain]: null, // No V4 subgraph for Worldchain yet
      [Chain.Solana]: null,
      [Chain.UnknownChain]: null,
      // 测试网已移除: EthereumGoerli, EthereumSepolia, ArbitrumSepolia, BaseSepolia, AstrochainSepolia, MonadTestnet
    }

    const v4Key = chainToV4Key[chain]
    if (v4Key && SUBGRAPH_URLS.v4[v4Key]) {
      // Use chain-specific V4 subgraph
      return buildSubgraphUrlWithApiKey(SUBGRAPH_URLS.v4[v4Key], apiKey)
    }

    // Fallback to global V4 URL if configured
    if (graphQLConfig.UNISWAP_V4_SUBGRAPH_URL) {
      return graphQLConfig.UNISWAP_V4_SUBGRAPH_URL
    }

    // Final fallback: use Ethereum V4 subgraph
    if (SUBGRAPH_URLS.v4.ethereum) {
      return buildSubgraphUrlWithApiKey(SUBGRAPH_URLS.v4.ethereum, apiKey)
    }

    // Last resort: fallback to V3 URL
    return getSubgraphUrlForChain(chain)
  }

  // For V3 or default, use the chain-specific V3 subgraph URL
  return getSubgraphUrlForChain(chain)
}

/**
 * Create Apollo Client for a specific chain's subgraph with optional protocol version
 *
 * This function caches clients to avoid recreating them on every call.
 * Each chain-protocolVersion (及可选的 queryTimeout) 组合对应一个 Apollo Client。
 * 与 server.ts 一致：配置可从请求获取（context.subgraphQueryTimeout 传入 options.queryTimeout）。
 */
export function createChainApolloClient(
  chain: Chain,
  protocolVersion: ProtocolVersion = ProtocolVersionEnum.V3,
  options?: ChainApolloClientOptions,
): ApolloClient<NormalizedCacheObject> {
  const defaultTimeout = graphQLConfig.SUBGRAPH_QUERY_TIMEOUT || 30000
  const queryTimeout =
    options?.queryTimeout != null && options.queryTimeout > 0
      ? options.queryTimeout
      : defaultTimeout
  const cacheKey =
    options?.queryTimeout != null
      ? `${chain}-${protocolVersion}-${queryTimeout}`
      : `${chain}-${protocolVersion}`

  const cached = apolloClientCache.get(cacheKey)
  if (cached) {
    return cached
  }

  const subgraphUrl = getSubgraphUrlForProtocol(chain, protocolVersion)
  const httpLink = createHttpLinkWithTimeout(subgraphUrl, queryTimeout)
  const authLink = createAuthLink(subgraphUrl)

  const client = new ApolloClient({
    link: authLink.concat(stripEmptyGraphQLErrorsLink).concat(httpLink),
    ...DEFAULT_APOLLO_CLIENT_OPTIONS,
  })

  apolloClientCache.set(cacheKey, client)

  getLogger().debug(
    `Created and cached Apollo Client for chain ${chain} protocol ${protocolVersion} (subgraph: ${subgraphUrl}, timeout: ${queryTimeout}ms)`,
  )

  return client
}

/**
 * Stop cached subgraph Apollo clients and release HTTP handles (Jest worker teardown / graceful shutdown).
 */
export async function shutdownChainApolloClientsForTests(): Promise<void> {
  for (const client of apolloClientCache.values()) {
    try {
      await client.stop()
    } catch {
      /* ignore per-client stop */
    }
  }
  apolloClientCache.clear()
  try {
    await apolloClient.stop()
  } catch {
    /* ignore */
  }
}

/**
 * Get or create Apollo Client for a specific chain
 * 可选 options.queryTimeout 与 server context.subgraphQueryTimeout 一致，由请求 variables 覆盖。
 */
export function getChainApolloClient(
  chain: Chain,
  protocolVersion?: ProtocolVersion,
  options?: ChainApolloClientOptions,
): ApolloClient<NormalizedCacheObject> {
  return createChainApolloClient(chain, protocolVersion ?? ProtocolVersionEnum.V3, options)
}

/**
 * Pre-initialized Apollo Clients for all chains
 *
 * This is a lazy-initialized cache that creates clients on-demand.
 * Use getChainApolloClient() or createChainApolloClient() instead of accessing this directly.
 */
export const apolloChainClients: Record<Chain, ApolloClient<NormalizedCacheObject>> = new Proxy(
  {} as Record<Chain, ApolloClient<NormalizedCacheObject>>,
  {
    get(target, prop: Chain) {
      if (prop in target) {
        return target[prop]
      }
      // Lazy initialization: create client when accessed
      const client = createChainApolloClient(prop)
      target[prop] = client
      return client
    },
  },
)

/**
 * Create default Apollo Client instance (for backward compatibility)
 *
 * Uses the default V3 subgraph URL and shared configuration.
 */
const defaultQueryTimeout = graphQLConfig.SUBGRAPH_QUERY_TIMEOUT || 30000
const defaultHttpLink = createHttpLinkWithTimeout(
  graphQLConfig.UNISWAP_V3_SUBGRAPH_URL,
  defaultQueryTimeout,
)
const defaultAuthLink = createAuthLink(graphQLConfig.UNISWAP_V3_SUBGRAPH_URL)

const apolloClient = new ApolloClient({
  link: defaultAuthLink.concat(stripEmptyGraphQLErrorsLink).concat(defaultHttpLink),
  ...DEFAULT_APOLLO_CLIENT_OPTIONS,
})

export default apolloClient

// 再导出 chainAddresses 的链映射与 getChainId，与 chainAddresses 完全一致（单一数据源）
export { CHAIN_ID_TO_CHAIN, CHAIN_TO_CHAIN_ID, getChainId, isValidChainId }

/** 与 chainApolloClientOptionsFromContext.ts 同源，供仍从 client 入口引用的代码使用 */
export { getChainApolloClientOptionsFromContext } from './chainApolloClientOptionsFromContext.js'
export type { ChainApolloClientOptions } from './chainApolloClientOptionsFromContext.js'
