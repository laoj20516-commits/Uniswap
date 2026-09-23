/**
 * GraphQL 子图与 Apollo 基础配置（环境变量）
 *
 * 本文件仅提供「基础配置」；与 ConnectRPC / Trading API 一致，请求级可覆盖项由请求体/context 提供：
 * - 子图查询超时：variables.subgraphQueryTimeout → graphql/server.ts 写入 context → graphql/client.ts createChainApolloClient(..., options) 使用。
 * - 日志级别：variables.logLevel / header x-graphql-log-level → server context.logLevel。
 */
// server/src/config/graphql.ts
import { resolve } from 'path'
import { isUnitTestRuntime } from 'utilities/src/environment/unitTestRuntime.js'
import { getLogger } from '../utils/logger.js'
import { redactSubgraphUrlForLog } from '../utils/redactSubgraphUrlForLog.js'
import { getRepoRootDir } from '../utils/runtimePaths.js'
import { loadRepoEnvDefaultsOnce } from './loadRepoEnvDefaults.js'
import { resolveRuntimeNodeEnv } from './resolveRuntimeNodeEnv.js'

const repoRootDir = getRepoRootDir()

loadRepoEnvDefaultsOnce()
const defaultsPath = resolve(repoRootDir, '.env.defaults')
const backendCliQuietStartup =
  process.env.BACKEND_CLI_QUIET_STARTUP === '1' || process.env.BACKEND_CLI_QUIET_STARTUP === 'true'

const DEFAULT_MIN_USABLE_SUBGRAPH_POOL_PRICE = 1e-6

function parseMinUsableSubgraphPoolPriceFromEnv(): number {
  const raw = process.env.MIN_USABLE_SUBGRAPH_POOL_PRICE
  if (raw === undefined || String(raw).trim() === '') {
    return DEFAULT_MIN_USABLE_SUBGRAPH_POOL_PRICE
  }
  const n = Number(String(raw).trim())
  if (!Number.isFinite(n) || n <= 0) {
    if (!backendCliQuietStartup) {
      // eslint-disable-next-line no-console
      console.warn(
        `[GraphQL] MIN_USABLE_SUBGRAPH_POOL_PRICE invalid (${JSON.stringify(
          raw,
        )}), using default ${DEFAULT_MIN_USABLE_SUBGRAPH_POOL_PRICE}`,
      )
    }
    return DEFAULT_MIN_USABLE_SUBGRAPH_POOL_PRICE
  }
  return n
}
if (!isUnitTestRuntime() && !backendCliQuietStartup) {
  // eslint-disable-next-line no-console
  console.log('[GraphQL Config] Loaded .env.defaults from:', defaultsPath)
}

export interface GraphQLConfig {
  // 主要子图 URL (V3)
  UNISWAP_V3_SUBGRAPH_URL: string
  // V2 子图 URL (可选，如果未配置则使用 V3 URL 或回退)
  UNISWAP_V2_SUBGRAPH_URL?: string
  // V4 子图 URL (可选，如果未配置则使用 V3 URL 或回退)
  UNISWAP_V4_SUBGRAPH_URL?: string
  // TheGraph API Key
  THEGRAPH_API_KEY?: string
  // 备用子图 URL（如果主 URL 失败）
  FALLBACK_SUBGRAPH_URL?: string
  // 子图查询超时时间（毫秒），默认 30 秒，可通过环境变量 SUBGRAPH_QUERY_TIMEOUT 配置
  SUBGRAPH_QUERY_TIMEOUT?: number
  /**
   * 价史/K 线：子图 `token0Price`/`token1Price` 须同时大于该值才直用子图列，否则走 sqrt/tick（V3/V4）或储备比（V2）。
   * 由环境变量 `MIN_USABLE_SUBGRAPH_POOL_PRICE` 配置，默认 `1e-6`，须为正数。
   */
  minUsableSubgraphPoolPrice: number
  // 主网 API URL（chains + didToNonEvmAddresses），未配置则主网解析不启用
  MAINNET_API_URL?: string
  // 主网子图 ID（与 MAINNET_API_URL 二选一）；与 THEGRAPH_API_KEY 拼接为 URL
  MAINNET_SUBGRAPH_ID?: string
  // Volume Mainnet 子图 URL（pools + dailyPoolSnapshots，用于 volume/TVL 等）
  VOLUME_MAINNET_SUBGRAPH_URL?: string
  // crvUSD Mainnet 子图 URL（volume/crvusd-mainnet，用于 crvUSD 相关数据）
  CRVUSD_MAINNET_SUBGRAPH_URL?: string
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
 * 子图 endpoint 必须是 Node `fetch` 可用的绝对 URL。
 * `.env.defaults` 等处的相对路径（如 `/subgraphs/name/uniswap/uniswap-v3`）无 host，会拖垮 `new URL()` 校验与运行时请求，视为未配置并顺延候选。
 */
function pickAbsoluteSubgraphUrl(...candidates: (string | undefined | null)[]): string | undefined {
  for (const c of candidates) {
    if (c == null) {
      continue
    }
    const t = String(c).trim()
    if (t === '') {
      continue
    }
    if (!t.startsWith('http://') && !t.startsWith('https://')) {
      continue
    }
    try {
      const u = new URL(t)
      if (u.protocol === 'http:' || u.protocol === 'https:') {
        return t
      }
    } catch {
      continue
    }
  }
  return undefined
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

// 不同链的子图配置
// 注意：许多链可能没有官方的 Uniswap V3 子图，这些链会使用环境变量配置或回退到默认子图
//
// ⚠️ 不能直接使用本地目录路径（如 packages/uniswap-v2-subgraph）。配置项必须是「运行中子图的 HTTP URL」：
//    - 先用 packages/uniswap-v2-subgraph、uniswap-v3-subgraph、uniswap-v4-subgraph 构建并部署到 graph-node；
//    - 再在 .env.defaults 中设置对应 URL，例如本地开发：
//        UNISWAP_V2_SUBGRAPH_URL=http://localhost:8000/subgraphs/name/uniswap/uniswap-v2
//        UNISWAP_V3_SUBGRAPH_URL=http://localhost:8000/subgraphs/name/uniswap/uniswap-v3
//        UNISWAP_V4_SUBGRAPH_URL=http://localhost:8000/subgraphs/name/uniswap/uniswap-v4
//    子图名称以各 package 的 subgraph.yaml / 部署脚本为准。
/** 官方 V3 部署 ID 见 https://docs.uniswap.org/api/subgraph/overview（勿使用已失效的 Ei5typ… 等旧 ID） */
const UNISWAP_V3_ETHEREUM_MAINNET_DEPLOYMENT_ID = '5zvR82QoaXYFyDEKLZ9t6v9adgnptxYpKpSbxtgVENFV'
const UNISWAP_V3_POLYGON_DEPLOYMENT_ID = '3hCPRGf4z88VC5rsBKU5AA9FBBq5nF3jbKJG7VZCbhjm'
const UNISWAP_V3_ARBITRUM_DEPLOYMENT_ID = 'FbCGRftH4a3yZugY7TnbYgPJVEv2LvMT6oF1fxPe9aJM'
const UNISWAP_V3_OPTIMISM_DEPLOYMENT_ID = 'Cghf4LfVqPiFw6fp6Y5X5Ubc8UpmUhSfJL82zwiBFLaj'
const UNISWAP_V3_BASE_DEPLOYMENT_ID = '43Hwfi3dJSoGpyas9VwNoDAv55yjgGrPpNSmbQZArzMG'
const UNISWAP_V3_BSC_DEPLOYMENT_ID = 'F85MNzUGYqgSHSHRGgeVMNsdnW1KtZSVgFULumXRZTw2'
const UNISWAP_V3_AVALANCHE_DEPLOYMENT_ID = 'GVH9h9KZ9CqheUEL93qMbq7QwgoBu32QXQDPR6bev4Eo'

export const SUBGRAPH_URLS = {
  // 以太坊主网
  // Note: The old public endpoint (api.thegraph.com/subgraphs/name/...) has been removed
  // You need to use The Graph decentralized network with API key:
  // https://gateway.thegraph.com/api/[api-key]/subgraphs/id/[subgraph-id]
  // Or configure UNISWAP_V3_SUBGRAPH_URL environment variable
  ethereum: {
    // For The Graph decentralized network, use format:
    // https://gateway.thegraph.com/api/[api-key]/subgraphs/id/[subgraph-id]
    // Or if you have a subgraph name: https://gateway.thegraph.com/api/[api-key]/subgraphs/name/[subgraph-name]
    // Set UNISWAP_V3_SUBGRAPH_URL or ETHEREUM_SUBGRAPH_URL environment variable with full URL including API key
    mainnet:
      process.env.UNISWAP_V3_SUBGRAPH_URL ||
      process.env.ETHEREUM_SUBGRAPH_URL ||
      (process.env.THEGRAPH_API_KEY
        ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/${UNISWAP_V3_ETHEREUM_MAINNET_DEPLOYMENT_ID}`
        : `https://gateway.thegraph.com/api/subgraphs/id/${UNISWAP_V3_ETHEREUM_MAINNET_DEPLOYMENT_ID}`), // Uniswap V3 Ethereum（docs 官方 ID）
    goerli:
      process.env.ETHEREUM_GOERLI_SUBGRAPH_URL ||
      'https://api.thegraph.com/subgraphs/name/uniswap/uniswap-v3-goerli', // May be deprecated
    sepolia: process.env.ETHEREUM_SEPOLIA_SUBGRAPH_URL || process.env.UNISWAP_V3_SUBGRAPH_URL || '', // Sepolia may use mainnet subgraph or separate config
  },
  // Polygon
  // Note: Old api.thegraph.com endpoints are deprecated. Use The Graph decentralized network with API key.
  // Format: https://gateway.thegraph.com/api/[api-key]/subgraphs/id/[subgraph-id]
  // Or configure POLYGON_SUBGRAPH_URL environment variable
  polygon: {
    mainnet:
      process.env.POLYGON_SUBGRAPH_URL ||
      (process.env.THEGRAPH_API_KEY
        ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/${UNISWAP_V3_POLYGON_DEPLOYMENT_ID}`
        : `https://gateway.thegraph.com/api/subgraphs/id/${UNISWAP_V3_POLYGON_DEPLOYMENT_ID}`),
  },
  // Arbitrum
  // Note: Old api.thegraph.com endpoints are deprecated. Use The Graph decentralized network with API key.
  arbitrum: {
    one:
      process.env.ARBITRUM_SUBGRAPH_URL ||
      (process.env.THEGRAPH_API_KEY
        ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/${UNISWAP_V3_ARBITRUM_DEPLOYMENT_ID}`
        : `https://gateway.thegraph.com/api/subgraphs/id/${UNISWAP_V3_ARBITRUM_DEPLOYMENT_ID}`),
    sepolia:
      process.env.ARBITRUM_SEPOLIA_SUBGRAPH_URL ||
      (process.env.THEGRAPH_API_KEY
        ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/${UNISWAP_V3_ARBITRUM_DEPLOYMENT_ID}`
        : `https://gateway.thegraph.com/api/subgraphs/id/${UNISWAP_V3_ARBITRUM_DEPLOYMENT_ID}`),
  },
  // Optimism
  // Note: Old api.thegraph.com endpoints are deprecated. Use The Graph decentralized network with API key.
  optimism: {
    mainnet:
      process.env.OPTIMISM_SUBGRAPH_URL ||
      (process.env.THEGRAPH_API_KEY
        ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/${UNISWAP_V3_OPTIMISM_DEPLOYMENT_ID}`
        : `https://gateway.thegraph.com/api/subgraphs/id/${UNISWAP_V3_OPTIMISM_DEPLOYMENT_ID}`),
  },
  // Base
  // Note: Old api.thegraph.com endpoints are deprecated. Use The Graph decentralized network with API key.
  base: {
    mainnet:
      process.env.BASE_SUBGRAPH_URL ||
      (process.env.THEGRAPH_API_KEY
        ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/${UNISWAP_V3_BASE_DEPLOYMENT_ID}`
        : `https://gateway.thegraph.com/api/subgraphs/id/${UNISWAP_V3_BASE_DEPLOYMENT_ID}`),
    sepolia:
      process.env.BASE_SEPOLIA_SUBGRAPH_URL ||
      (process.env.THEGRAPH_API_KEY
        ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/${UNISWAP_V3_BASE_DEPLOYMENT_ID}`
        : `https://gateway.thegraph.com/api/subgraphs/id/${UNISWAP_V3_BASE_DEPLOYMENT_ID}`),
  },
  // Avalanche - 可能没有官方子图，使用环境变量或回退
  avalanche: {
    mainnet:
      process.env.AVALANCHE_SUBGRAPH_URL ||
      (process.env.THEGRAPH_API_KEY
        ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/${UNISWAP_V3_AVALANCHE_DEPLOYMENT_ID}`
        : `https://gateway.thegraph.com/api/subgraphs/id/${UNISWAP_V3_AVALANCHE_DEPLOYMENT_ID}`),
  },
  // Celo - 使用环境变量或默认子图 ID
  celo: {
    mainnet:
      process.env.CELO_SUBGRAPH_URL ||
      (process.env.THEGRAPH_API_KEY
        ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/ESdrTJ3twMwWVoQ1hUE2u7PugEHX3QkenudD6aXCkDQ4`
        : 'https://gateway.thegraph.com/api/subgraphs/id/ESdrTJ3twMwWVoQ1hUE2u7PugEHX3QkenudD6aXCkDQ4'), // Uniswap V3 Celo
  },
  // BNB (Binance Smart Chain) - 使用环境变量或默认子图 ID（docs: BSC V3）
  bnb: {
    mainnet:
      process.env.BNB_SUBGRAPH_URL ||
      (process.env.THEGRAPH_API_KEY
        ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/${UNISWAP_V3_BSC_DEPLOYMENT_ID}`
        : `https://gateway.thegraph.com/api/subgraphs/id/${UNISWAP_V3_BSC_DEPLOYMENT_ID}`),
  },
  // Blast - 使用环境变量或默认子图 ID
  blast: {
    mainnet:
      process.env.BLAST_SUBGRAPH_URL ||
      (process.env.THEGRAPH_API_KEY
        ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/2LHovKznvo8YmKC9ZprPjsYAZDCc4K5q4AYz8s3cnQn1`
        : 'https://gateway.thegraph.com/api/subgraphs/id/2LHovKznvo8YmKC9ZprPjsYAZDCc4K5q4AYz8s3cnQn1'), // Uniswap V3 Blast
  },
  // Zora - 可能没有官方子图，使用环境变量或回退
  zora: {
    mainnet: process.env.ZORA_SUBGRAPH_URL || '',
  },
  // ZkSync - 可能没有官方子图，使用环境变量或回退
  zksync: {
    mainnet: process.env.ZKSYNC_SUBGRAPH_URL || '',
  },
  // Unichain - 可能没有官方子图，使用环境变量或回退
  unichain: {
    mainnet: process.env.UNICHAIN_SUBGRAPH_URL || '',
  },
  // Soneium - 可能没有官方子图，使用环境变量或回退
  soneium: {
    mainnet: process.env.SONEIUM_SUBGRAPH_URL || '',
  },
  // Worldchain - 可能没有官方子图，使用环境变量或回退
  worldchain: {
    mainnet: process.env.WORLDCHAIN_SUBGRAPH_URL || '',
  },
  xlayer: {
    mainnet: process.env.XLAYER_SUBGRAPH_URL || '',
  },
  // Monad mainnet (env may still use legacy MONAD_TESTNET_SUBGRAPH_URL as fallback)
  monad: {
    mainnet: process.env.MONAD_SUBGRAPH_URL || process.env.MONAD_TESTNET_SUBGRAPH_URL || '',
  },
  // 测试网
  testnets: {
    astrochainSepolia: process.env.ASTROCHAIN_SEPOLIA_SUBGRAPH_URL || '',
  },
  // 本地开发
  local: {
    local: 'http://localhost:8000/subgraphs/name/uniswap/uniswap-v3',
  },
  // Volume Mainnet subgraph (pools + dailyPoolSnapshots: virtualPrice, lpPriceUSD)
  volumeMainnet:
    process.env.VOLUME_MAINNET_SUBGRAPH_URL ||
    (process.env.THEGRAPH_API_KEY
      ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/6NkLKJQbjtpYir45Pvj61gvTkLeunEeEBFXGwisC35TB`
      : 'https://gateway.thegraph.com/api/subgraphs/id/6NkLKJQbjtpYir45Pvj61gvTkLeunEeEBFXGwisC35TB'),
  // crvUSD Mainnet subgraph (volume/crvusd-mainnet)
  crvusdMainnet:
    process.env.CRVUSD_MAINNET_SUBGRAPH_URL ||
    'http://localhost:8000/subgraphs/name/volume/crvusd-mainnet',
  // Uniswap V2 Subgraph URLs (按链配置)
  // 格式：https://gateway.thegraph.com/api/[api-key]/subgraphs/id/[subgraph-id]
  v2: {
    ethereum:
      process.env.UNISWAP_V2_SUBGRAPH_URL ||
      (process.env.THEGRAPH_API_KEY
        ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/A3Np3RQbaBA6oKJgiwDJeo5T3zrYfGHPWFYayMwtNDum`
        : 'https://gateway.thegraph.com/api/subgraphs/id/A3Np3RQbaBA6oKJgiwDJeo5T3zrYfGHPWFYayMwtNDum'), // Uniswap V2 Ethereum
    base:
      process.env.BASE_V2_SUBGRAPH_URL ||
      (process.env.THEGRAPH_API_KEY
        ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/5uduUsDuECn5mnBptTr9DLXendQ8JZip5Tzwuv4pWrBr`
        : 'https://gateway.thegraph.com/api/subgraphs/id/5uduUsDuECn5mnBptTr9DLXendQ8JZip5Tzwuv4pWrBr'), // Uni V2 Base (uniswapFactories + launchedTokens schema)
    arbitrum:
      process.env.ARBITRUM_V2_SUBGRAPH_URL ||
      (process.env.THEGRAPH_API_KEY
        ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/CStW6CSQbHoXsgKuVCrk3uShGA4JX3CAzzv2x9zaGf8w`
        : 'https://gateway.thegraph.com/api/subgraphs/id/CStW6CSQbHoXsgKuVCrk3uShGA4JX3CAzzv2x9zaGf8w'), // Uniswap V2 Arbitrum
    polygon:
      process.env.POLYGON_V2_SUBGRAPH_URL ||
      (process.env.THEGRAPH_API_KEY
        ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/EXBcAqmvQi6VAnE9X4MNK83LPeA6c1PsGskffbmThoeK`
        : 'https://gateway.thegraph.com/api/subgraphs/id/EXBcAqmvQi6VAnE9X4MNK83LPeA6c1PsGskffbmThoeK'), // Uniswap V2 Polygon
    bsc:
      process.env.BSC_V2_SUBGRAPH_URL ||
      (process.env.THEGRAPH_API_KEY
        ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/8EjCaWZumyAfN3wyB4QnibeeXaYS8i4sp1PiWT91AGrt`
        : 'https://gateway.thegraph.com/api/subgraphs/id/8EjCaWZumyAfN3wyB4QnibeeXaYS8i4sp1PiWT91AGrt'), // Uniswap V2 BSC
    unichain:
      process.env.UNICHAIN_V2_SUBGRAPH_URL ||
      (process.env.THEGRAPH_API_KEY
        ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/8vvhJXc9Fi2xpc3wXtRpYrWVYfcxThU973HhBukmFh83`
        : 'https://gateway.thegraph.com/api/subgraphs/id/8vvhJXc9Fi2xpc3wXtRpYrWVYfcxThU973HhBukmFh83'), // Uniswap V2 Unichain
  },
  // Uniswap V4 Subgraph URLs (按链配置)
  // 格式：https://gateway.thegraph.com/api/[api-key]/subgraphs/id/[subgraph-id]
  v4: {
    ethereum:
      process.env.UNISWAP_V4_SUBGRAPH_URL ||
      (process.env.THEGRAPH_API_KEY
        ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/AdA6Ax3jtct69NnXfxNjWtPTe9gMtSEZx2tTQcT4VHu`
        : 'https://gateway.thegraph.com/api/subgraphs/id/AdA6Ax3jtct69NnXfxNjWtPTe9gMtSEZx2tTQcT4VHu'), // Uniswap V4 Ethereum
    base:
      process.env.BASE_V4_SUBGRAPH_URL ||
      (process.env.THEGRAPH_API_KEY
        ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/DiYPVdygkfjDWhbxGSqAQxwBKmfKnkWQojqeM2rkLb3G`
        : 'https://gateway.thegraph.com/api/subgraphs/id/DiYPVdygkfjDWhbxGSqAQxwBKmfKnkWQojqeM2rkLb3G'), // Uniswap V4 Base
    arbitrum:
      process.env.ARBITRUM_V4_SUBGRAPH_URL ||
      (process.env.THEGRAPH_API_KEY
        ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/HNCFA9TyBqpo5qpe6QreQABAA1kV8g46mhkCcicu6v2R`
        : 'https://gateway.thegraph.com/api/subgraphs/id/HNCFA9TyBqpo5qpe6QreQABAA1kV8g46mhkCcicu6v2R'), // Uniswap V4 Arbitrum
    bnb:
      process.env.BNB_V4_SUBGRAPH_URL ||
      (process.env.THEGRAPH_API_KEY
        ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/EAq1nJKgjnuKH6Gj4RFjCW7LcL7E2uipbncdwV7TTWkX`
        : 'https://gateway.thegraph.com/api/subgraphs/id/EAq1nJKgjnuKH6Gj4RFjCW7LcL7E2uipbncdwV7TTWkX'), // Uniswap V4 BNB
    bsc:
      process.env.BSC_V4_SUBGRAPH_URL ||
      (process.env.THEGRAPH_API_KEY
        ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/G5TsTKNi8yhPSV7kycaE23oWbqv9zzNqR49FoEQjzq1r`
        : 'https://gateway.thegraph.com/api/subgraphs/id/G5TsTKNi8yhPSV7kycaE23oWbqv9zzNqR49FoEQjzq1r'), // Uniswap V4 BSC
    unichain:
      process.env.UNICHAIN_V4_SUBGRAPH_URL ||
      (process.env.THEGRAPH_API_KEY
        ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/aa3YpPCxatg4LaBbLFuv2iBC8Jvs9u3hwt5GTpS4Kit`
        : 'https://gateway.thegraph.com/api/subgraphs/id/aa3YpPCxatg4LaBbLFuv2iBC8Jvs9u3hwt5GTpS4Kit'), // Uniswap V4 Unichain
    polygon:
      process.env.POLYGON_V4_SUBGRAPH_URL ||
      (process.env.THEGRAPH_API_KEY
        ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/CwpebM66AH5uqS5sreKij8yEkkPcHvmyEs7EwFtdM5ND`
        : 'https://gateway.thegraph.com/api/subgraphs/id/CwpebM66AH5uqS5sreKij8yEkkPcHvmyEs7EwFtdM5ND'), // Uniswap V4 Polygon
    avalanche:
      process.env.AVALANCHE_V4_SUBGRAPH_URL ||
      (process.env.THEGRAPH_API_KEY
        ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/49JxRo9FGxWpSf5Y5GKQPj5NUpX2HhpoZHpGzNEWQZjq`
        : 'https://gateway.thegraph.com/api/subgraphs/id/49JxRo9FGxWpSf5Y5GKQPj5NUpX2HhpoZHpGzNEWQZjq'), // Uniswap V4 Avalanche
    optimism:
      process.env.OPTIMISM_V4_SUBGRAPH_URL ||
      (process.env.THEGRAPH_API_KEY
        ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/6RBtsmGUYfeLeZsYyxyKSUiaA6WpuC69shMEQ1Cfuj9u`
        : 'https://gateway.thegraph.com/api/subgraphs/id/6RBtsmGUYfeLeZsYyxyKSUiaA6WpuC69shMEQ1Cfuj9u'), // Uniswap V4 Optimism
    blast:
      process.env.BLAST_V4_SUBGRAPH_URL ||
      (process.env.THEGRAPH_API_KEY
        ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/FCHYK3Ab6bBnkfeCKRhFbs1Q8rX4yt6rKJibpDTC74ns`
        : 'https://gateway.thegraph.com/api/subgraphs/id/FCHYK3Ab6bBnkfeCKRhFbs1Q8rX4yt6rKJibpDTC74ns'), // Uniswap V4 Blast
  },
} as const

/** 公网 Uniswap V3 以太坊主网子图（无相对路径）；用于生产回退与 FALLBACK_SUBGRAPH_URL。 */
function defaultGatewayV3EthereumMainnetSubgraphUrl(): string {
  return process.env.THEGRAPH_API_KEY
    ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/${UNISWAP_V3_ETHEREUM_MAINNET_DEPLOYMENT_ID}`
    : `https://gateway.thegraph.com/api/subgraphs/id/${UNISWAP_V3_ETHEREUM_MAINNET_DEPLOYMENT_ID}`
}

// 获取环境配置
export function getGraphQLConfig(): GraphQLConfig {
  const nodeEnv = resolveRuntimeNodeEnv()
  const isProd = nodeEnv === 'production'
  const isDev = nodeEnv === 'development'
  let apiKey: string | undefined = process.env.THEGRAPH_API_KEY

  // 子图查询超时时间（毫秒），默认 30 秒，可通过环境变量 SUBGRAPH_QUERY_TIMEOUT 配置
  // 对于慢链（如 OPTIMISM），可以设置为更长的超时时间（例如 60000 = 60 秒）
  // ✅ 显式类型注解，确保类型与 GraphQLConfig 接口一致
  const subgraphTimeout: number = process.env.SUBGRAPH_QUERY_TIMEOUT
    ? parseInt(process.env.SUBGRAPH_QUERY_TIMEOUT, 10)
    : 30000 // 默认 30 秒

  const minUsableSubgraphPoolPrice = parseMinUsableSubgraphPoolPriceFromEnv()

  // Check if UNISWAP_V3_SUBGRAPH_URL contains an embedded API key
  const v3Url = process.env.UNISWAP_V3_SUBGRAPH_URL
  if (v3Url && !apiKey) {
    const extractedKey = extractApiKeyFromUrl(v3Url)
    if (extractedKey) {
      apiKey = extractedKey
    }
  }

  // 生产环境：使用官方 Uniswap 子图或自定义生产子图
  if (isProd) {
    const v3MainnetPublicFallback = defaultGatewayV3EthereumMainnetSubgraphUrl()
    const baseProductionUrl =
      pickAbsoluteSubgraphUrl(
        process.env.AWS_API_ENDPOINT,
        process.env.UNISWAP_V3_SUBGRAPH_URL,
        process.env.PRODUCTION_SUBGRAPH_URL,
        SUBGRAPH_URLS.ethereum.mainnet,
        v3MainnetPublicFallback,
      ) ?? v3MainnetPublicFallback
    const productionUrl = buildSubgraphUrlWithApiKey(baseProductionUrl, apiKey)

    // V2 Subgraph URL - 优先使用环境变量，否则使用默认的官方 subgraph ID
    // 默认使用新的 gateway.thegraph.com 格式和官方 V2 subgraph ID
    const v2PublicLiteral =
      'https://gateway.thegraph.com/api/subgraphs/id/A3Np3RQbaBA6oKJgiwDJeo5T3zrYfGHPWFYayMwtNDum'
    const baseV2Url =
      pickAbsoluteSubgraphUrl(
        process.env.UNISWAP_V2_SUBGRAPH_URL,
        process.env.AWS_API_ENDPOINT,
        SUBGRAPH_URLS.v2.ethereum,
        v2PublicLiteral,
      ) ?? v2PublicLiteral
    const v2Url = buildSubgraphUrlWithApiKey(baseV2Url, apiKey)

    // V4 Subgraph URL - 优先使用环境变量，否则使用 Ethereum 主网的默认 V4 subgraph ID
    // 默认使用 Ethereum 主网的 V4 subgraph ID
    const v4EthPublicFallback = process.env.THEGRAPH_API_KEY
      ? `https://gateway.thegraph.com/api/${process.env.THEGRAPH_API_KEY}/subgraphs/id/AdA6Ax3jtct69NnXfxNjWtPTe9gMtSEZx2tTQcT4VHu`
      : `https://gateway.thegraph.com/api/subgraphs/id/AdA6Ax3jtct69NnXfxNjWtPTe9gMtSEZx2tTQcT4VHu`
    const baseV4Url =
      pickAbsoluteSubgraphUrl(
        process.env.UNISWAP_V4_SUBGRAPH_URL,
        process.env.AWS_API_ENDPOINT,
        SUBGRAPH_URLS.v4.ethereum,
        v4EthPublicFallback,
      ) ?? v4EthPublicFallback
    const v4Url = buildSubgraphUrlWithApiKey(baseV4Url, apiKey)

    // ✅ 显式类型注解，确保返回值完全匹配 GraphQLConfig 接口
    const config: GraphQLConfig = {
      UNISWAP_V3_SUBGRAPH_URL: productionUrl,
      UNISWAP_V2_SUBGRAPH_URL: v2Url,
      UNISWAP_V4_SUBGRAPH_URL: v4Url,
      THEGRAPH_API_KEY: apiKey,
      FALLBACK_SUBGRAPH_URL: buildSubgraphUrlWithApiKey(
        pickAbsoluteSubgraphUrl(
          SUBGRAPH_URLS.ethereum.mainnet,
          defaultGatewayV3EthereumMainnetSubgraphUrl(),
        ) ?? defaultGatewayV3EthereumMainnetSubgraphUrl(),
        apiKey,
      ),
      SUBGRAPH_QUERY_TIMEOUT: subgraphTimeout,
      minUsableSubgraphPoolPrice,
      MAINNET_API_URL: process.env.MAINNET_API_URL || '',
      MAINNET_SUBGRAPH_ID: process.env.MAINNET_SUBGRAPH_ID || '',
      VOLUME_MAINNET_SUBGRAPH_URL: buildSubgraphUrlWithApiKey(
        pickAbsoluteSubgraphUrl(
          process.env.VOLUME_MAINNET_SUBGRAPH_URL,
          SUBGRAPH_URLS.volumeMainnet,
        ) ?? SUBGRAPH_URLS.volumeMainnet,
        apiKey,
      ),
      CRVUSD_MAINNET_SUBGRAPH_URL: buildSubgraphUrlWithApiKey(
        pickAbsoluteSubgraphUrl(
          process.env.CRVUSD_MAINNET_SUBGRAPH_URL,
          SUBGRAPH_URLS.crvusdMainnet,
        ) ?? SUBGRAPH_URLS.crvusdMainnet,
        apiKey,
      ),
    }
    return config
  }

  // 开发环境：优先使用本地子图，失败时回退到官方子图
  if (isDev) {
    const baseDevelopmentUrl =
      pickAbsoluteSubgraphUrl(
        process.env.UNISWAP_V3_SUBGRAPH_URL,
        process.env.AWS_API_ENDPOINT,
        process.env.DEVELOPMENT_SUBGRAPH_URL,
        SUBGRAPH_URLS.local.local,
      ) ?? SUBGRAPH_URLS.local.local
    const developmentUrl = buildSubgraphUrlWithApiKey(baseDevelopmentUrl, apiKey)

    // V2 Subgraph URL - 优先使用环境变量，否则使用 Ethereum 主网的默认 V2 subgraph ID
    const baseV2Url =
      pickAbsoluteSubgraphUrl(
        process.env.UNISWAP_V2_SUBGRAPH_URL,
        SUBGRAPH_URLS.v2.ethereum,
        'http://localhost:8000/subgraphs/name/uniswap/uniswap-v2',
      ) ?? 'http://localhost:8000/subgraphs/name/uniswap/uniswap-v2'
    const v2Url = buildSubgraphUrlWithApiKey(baseV2Url, apiKey)

    // V4 Subgraph URL - 优先使用环境变量，否则使用 Ethereum 主网的默认 V4 subgraph ID
    const baseV4Url =
      pickAbsoluteSubgraphUrl(
        process.env.UNISWAP_V4_SUBGRAPH_URL,
        SUBGRAPH_URLS.v4.ethereum,
        'http://localhost:8000/subgraphs/name/uniswap/uniswap-v4',
      ) ?? 'http://localhost:8000/subgraphs/name/uniswap/uniswap-v4'
    const v4Url = buildSubgraphUrlWithApiKey(baseV4Url, apiKey)

    // ✅ 显式类型注解，确保返回值完全匹配 GraphQLConfig 接口
    const config: GraphQLConfig = {
      UNISWAP_V3_SUBGRAPH_URL: developmentUrl,
      UNISWAP_V2_SUBGRAPH_URL: v2Url,
      UNISWAP_V4_SUBGRAPH_URL: v4Url,
      THEGRAPH_API_KEY: apiKey,
      FALLBACK_SUBGRAPH_URL: buildSubgraphUrlWithApiKey(
        pickAbsoluteSubgraphUrl(
          SUBGRAPH_URLS.ethereum.mainnet,
          defaultGatewayV3EthereumMainnetSubgraphUrl(),
        ) ?? defaultGatewayV3EthereumMainnetSubgraphUrl(),
        apiKey,
      ),
      SUBGRAPH_QUERY_TIMEOUT: subgraphTimeout,
      minUsableSubgraphPoolPrice,
      MAINNET_API_URL: process.env.MAINNET_API_URL || '',
      MAINNET_SUBGRAPH_ID: process.env.MAINNET_SUBGRAPH_ID || '',
      VOLUME_MAINNET_SUBGRAPH_URL: buildSubgraphUrlWithApiKey(
        pickAbsoluteSubgraphUrl(
          process.env.VOLUME_MAINNET_SUBGRAPH_URL,
          SUBGRAPH_URLS.volumeMainnet,
        ) ?? SUBGRAPH_URLS.volumeMainnet,
        apiKey,
      ),
      CRVUSD_MAINNET_SUBGRAPH_URL: buildSubgraphUrlWithApiKey(
        pickAbsoluteSubgraphUrl(
          process.env.CRVUSD_MAINNET_SUBGRAPH_URL,
          SUBGRAPH_URLS.crvusdMainnet,
        ) ?? SUBGRAPH_URLS.crvusdMainnet,
        apiKey,
      ),
    }
    return config
  }

  // 默认配置（测试环境等）：优先使用本地子图
  const baseDefaultUrl =
    pickAbsoluteSubgraphUrl(
      process.env.AWS_API_ENDPOINT,
      process.env.UNISWAP_V3_SUBGRAPH_URL,
      SUBGRAPH_URLS.local.local,
    ) ?? SUBGRAPH_URLS.local.local
  const defaultUrl = buildSubgraphUrlWithApiKey(baseDefaultUrl, apiKey)

  // V2 Subgraph URL - 优先使用环境变量，否则使用 Ethereum 主网的默认 V2 subgraph ID
  const baseV2Url =
    pickAbsoluteSubgraphUrl(
      process.env.UNISWAP_V2_SUBGRAPH_URL,
      SUBGRAPH_URLS.v2.ethereum,
      'http://localhost:8000/subgraphs/name/uniswap/uniswap-v2',
    ) ?? 'http://localhost:8000/subgraphs/name/uniswap/uniswap-v2'
  const v2Url = buildSubgraphUrlWithApiKey(baseV2Url, apiKey)

  const baseV4Url =
    pickAbsoluteSubgraphUrl(
      process.env.UNISWAP_V4_SUBGRAPH_URL,
      SUBGRAPH_URLS.v4.ethereum,
      'http://localhost:8000/subgraphs/name/uniswap/uniswap-v4',
    ) ?? 'http://localhost:8000/subgraphs/name/uniswap/uniswap-v4'
  const v4Url = buildSubgraphUrlWithApiKey(baseV4Url, apiKey)

  // ✅ 显式类型注解，确保返回值完全匹配 GraphQLConfig 接口
  const config: GraphQLConfig = {
    UNISWAP_V3_SUBGRAPH_URL: defaultUrl,
    UNISWAP_V2_SUBGRAPH_URL: v2Url,
    UNISWAP_V4_SUBGRAPH_URL: v4Url,
    THEGRAPH_API_KEY: apiKey,
    FALLBACK_SUBGRAPH_URL: buildSubgraphUrlWithApiKey(
      pickAbsoluteSubgraphUrl(
        SUBGRAPH_URLS.ethereum.mainnet,
        defaultGatewayV3EthereumMainnetSubgraphUrl(),
      ) ?? defaultGatewayV3EthereumMainnetSubgraphUrl(),
      apiKey,
    ),
    SUBGRAPH_QUERY_TIMEOUT: subgraphTimeout,
    minUsableSubgraphPoolPrice,
    MAINNET_API_URL: process.env.MAINNET_API_URL || '',
    MAINNET_SUBGRAPH_ID: process.env.MAINNET_SUBGRAPH_ID || '',
    VOLUME_MAINNET_SUBGRAPH_URL: buildSubgraphUrlWithApiKey(
      pickAbsoluteSubgraphUrl(
        process.env.VOLUME_MAINNET_SUBGRAPH_URL,
        SUBGRAPH_URLS.volumeMainnet,
      ) ?? SUBGRAPH_URLS.volumeMainnet,
      apiKey,
    ),
    CRVUSD_MAINNET_SUBGRAPH_URL: buildSubgraphUrlWithApiKey(
      pickAbsoluteSubgraphUrl(
        process.env.CRVUSD_MAINNET_SUBGRAPH_URL,
        SUBGRAPH_URLS.crvusdMainnet,
      ) ?? SUBGRAPH_URLS.crvusdMainnet,
      apiKey,
    ),
  }
  return config
}

// 验证配置
export function validateGraphQLConfig(config: GraphQLConfig): void {
  if (!config.UNISWAP_V3_SUBGRAPH_URL) {
    throw new Error('UNISWAP_V3_SUBGRAPH_URL is required')
  }

  // 验证 URL 格式
  try {
    new URL(config.UNISWAP_V3_SUBGRAPH_URL)
  } catch (error) {
    throw new Error(`Invalid UNISWAP_V3_SUBGRAPH_URL: ${config.UNISWAP_V3_SUBGRAPH_URL}`)
  }
}

// 获取当前配置
export const graphQLConfig = getGraphQLConfig()

// 验证并导出配置
try {
  validateGraphQLConfig(graphQLConfig)

  // Check if API key is embedded in URL
  const urlHasApiKey = !!extractApiKeyFromUrl(graphQLConfig.UNISWAP_V3_SUBGRAPH_URL)
  const hasApiKey = !!graphQLConfig.THEGRAPH_API_KEY || urlHasApiKey

  // 与上方 .env.defaults 日志一致：test 下不刷屏；非 test 时对 URL 脱敏（与 generateLocalPoolsData redact 规则一致）
  if (!isUnitTestRuntime() && !backendCliQuietStartup) {
    const asLogUrl = (u: string | undefined) =>
      !u || u === 'Not configured' ? u ?? 'Not configured' : redactSubgraphUrlForLog(u)
    // eslint-disable-next-line no-console
    console.log('[GraphQL] Configuration loaded:', {
      v3Url: asLogUrl(graphQLConfig.UNISWAP_V3_SUBGRAPH_URL),
      v2Url: asLogUrl(graphQLConfig.UNISWAP_V2_SUBGRAPH_URL || 'Not configured'),
      v4Url: asLogUrl(graphQLConfig.UNISWAP_V4_SUBGRAPH_URL || 'Not configured'),
      volumeMainnetUrl: asLogUrl(graphQLConfig.VOLUME_MAINNET_SUBGRAPH_URL || 'Not configured'),
      crvusdMainnetUrl: asLogUrl(graphQLConfig.CRVUSD_MAINNET_SUBGRAPH_URL || 'Not configured'),
      hasApiKey,
      apiKeySource: graphQLConfig.THEGRAPH_API_KEY ? 'environment' : urlHasApiKey ? 'url' : 'none',
      fallback: asLogUrl(graphQLConfig.FALLBACK_SUBGRAPH_URL),
      queryTimeout: `${graphQLConfig.SUBGRAPH_QUERY_TIMEOUT || 30000}ms`,
      minUsableSubgraphPoolPrice: graphQLConfig.minUsableSubgraphPoolPrice,
      environment: resolveRuntimeNodeEnv(),
    })
  }
} catch (error) {
  const message = error instanceof Error ? error.message : String(error)
  getLogger().error('[GraphQL] Configuration error', { message })
  // Jest：勿 `process.exit(1)`，否则会干掉 worker，其它并行套件出现 “import after environment torn down” 等假失败。
  if (isUnitTestRuntime()) {
    throw new Error(`[GraphQL] Configuration error: ${message}`)
  }
  process.exit(1)
}
