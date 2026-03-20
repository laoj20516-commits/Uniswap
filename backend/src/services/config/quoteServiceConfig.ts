/**
 * Quote Service Configuration
 *
 * 本配置为报价服务内部行为（缓存、超时、gas 回退、路由缓存等），不包含前端 QuoteRequest 请求参数的默认值。
 * 前端请求参数名称（QuoteRequest）：tokenIn, tokenOut, tokenInChainId, tokenOutChainId, amount, type, swapper,
 * slippageTolerance?, routingPreference?, protocols? 等由前端必传或由路由层校验，与本配置无关。
 *
 * 生产环境对齐：默认值为生产常用量级；区块号/gas 价格可通过 env 按链覆盖，与链上保持一致。
 *
 * 链列表与链相关配置唯一数据源：backend/src/constants/chainAddresses.ts → ALL_CHAIN_IDS。
 * 下方每链默认值表 CHAIN_QUOTE_DEFAULTS 键须为 ALL_CHAIN_IDS 子集（build 时过滤），与前端 types.ts 一致；新增链见 backend/CHAIN_ID_SYNC_GUIDE.md。
 *
 * 生产环境按链覆盖（可选，仅合法值生效）：
 * - QUOTE_SERVICE_DEFAULT_GAS_PRICE_WEI_<chainId>  非负整数串
 * - QUOTE_SERVICE_DEFAULT_BLOCK_NUMBER_<chainId>    非负整数
 * - QUOTE_SERVICE_GAS_PRICE_MULTIPLIER_<chainId>    数值，限制在 [0.1, 10]
 *
 * Integrator 手续费（CLASSIC 报价 `portion` 字段，与前端 `SwapFeeInfo` 一致）：
 * - QUOTE_SERVICE_INTEGRATOR_PORTION_ENABLED — `true`/`1`（默认）允许应用；`false`/`0`/`no` 关闭
 * - QUOTE_SERVICE_INTEGRATOR_PORTION_BIPS — 0–10000，从 quoted output raw 按 bps 切分
 * - QUOTE_SERVICE_INTEGRATOR_PORTION_RECIPIENT — 0x…40 收款地址；BIPS>0 时必填
 * - QUOTE_SERVICE_INTEGRATOR_PORTION_STRICT_VALIDATION — `true` 时启动校验失败则进程退出（见 `quoteService.portion.ts`）
 * 配置加载结果进程内缓存，测试可调 clearQuoteServiceConfigCache() 后重载。
 *
 * 缓存 TTL 与 graphql/utils/CacheTTL.ts 统一；超时/延迟与 services/time-helpers TIME_INTERVALS 统一，env 可覆盖。
 */

import { parseSafe } from '../../types/scalars.js'
import { ALL_CHAIN_IDS, ChainId } from '../../constants/chainAddresses.js'
import { CACHE_TTL } from '../../graphql/utils/CacheTTL.js'
import { TIME_INTERVALS } from '../time-helpers/index.js'

const ENV_PREFIX = 'QUOTE_SERVICE_'

/** 解析 env 整数，无效或缺失时返回默认值 */
function parseEnvInt(key: string, defaultVal: number): number {
  const raw = process.env[key]
  if (raw === undefined || raw === '') return defaultVal
  const n = parseInt(raw, 10)
  return Number.isNaN(n) ? defaultVal : n
}

/** 解析 env 布尔：显式 'true' 为 true，'false' 或空为 false，未设置时用默认值 */
function parseEnvBool(key: string, defaultVal: boolean): boolean {
  const raw = process.env[key]
  if (raw === undefined) return defaultVal
  if (raw === 'false' || raw === '') return false
  return raw === 'true'
}

// ============================================================================
// 从链列表构建 Record，与 chainAddresses / enabledChains 完全一致
// ============================================================================

function buildRecordFromChainList<T>(
  chainIds: readonly number[],
  fallback: T,
  overrides: Partial<Record<number, T>>
): Record<number, T> {
  const result: Record<number, T> = {}
  for (const id of chainIds) {
    const n = Number(id)
    result[n] = (overrides[n] ?? fallback) as T
  }
  return result
}

/** 用于 gasPriceMultipliers / defaultBlockNumbers / defaultGasPrices 的链 ID 列表（与 chainAddresses.ALL_CHAIN_IDS、前端 packages/uniswap/src/features/chains/types.ts ALL_CHAIN_IDS 一致） */
const CHAIN_IDS_FOR_QUOTE_CONFIG = ALL_CHAIN_IDS as readonly number[]

// ============================================================================
// 每链报价默认值（唯一数据源；键须为 ALL_CHAIN_IDS 子集，未列出的链使用 fallback）
// 生产环境每链默认：无 RPC 时回退；数值略保守以降低交易失败率。
// ============================================================================

interface ChainQuoteDefaults {
  gasPriceMultiplier: number
  defaultBlockNumber: number
  defaultGasPriceWei: string
}

const CHAIN_QUOTE_DEFAULTS: Partial<Record<number, ChainQuoteDefaults>> = {
  [ChainId._1]: {
    gasPriceMultiplier: 1.0,
    defaultBlockNumber: 24500000,
    defaultGasPriceWei: '35000000000',
  },
  [ChainId._130]: { gasPriceMultiplier: 1.0, defaultBlockNumber: 12000000, defaultGasPriceWei: '100000' },
  [ChainId._137]: {
    gasPriceMultiplier: 0.9,
    defaultBlockNumber: 62000000,
    defaultGasPriceWei: '40000000000',
  },
  [ChainId._42161]: {
    gasPriceMultiplier: 1.2,
    defaultBlockNumber: 425000000,
    defaultGasPriceWei: '100000',
  },
  [ChainId._10]: {
    gasPriceMultiplier: 1.1,
    defaultBlockNumber: 130000000,
    defaultGasPriceWei: '100000',
  },
  [ChainId._8453]: {
    gasPriceMultiplier: 1.1,
    defaultBlockNumber: 18000000,
    defaultGasPriceWei: '100000',
  },
  [ChainId._56]: { gasPriceMultiplier: 1.0, defaultBlockNumber: 42000000, defaultGasPriceWei: '5000000000' },
  [ChainId._81457]: { gasPriceMultiplier: 1.0, defaultBlockNumber: 8500000, defaultGasPriceWei: '100000' },
  [ChainId._43114]: {
    gasPriceMultiplier: 1.0,
    defaultBlockNumber: 45000000,
    defaultGasPriceWei: '30000000000',
  },
  [ChainId._42220]: {
    gasPriceMultiplier: 1.0,
    defaultBlockNumber: 28000000,
    defaultGasPriceWei: '5000000000',
  },
  [ChainId._480]: { gasPriceMultiplier: 1.0, defaultBlockNumber: 3500000, defaultGasPriceWei: '100000' },
  [ChainId._1868]: { gasPriceMultiplier: 1.0, defaultBlockNumber: 2500000, defaultGasPriceWei: '100000' },
  [ChainId._7777777]: { gasPriceMultiplier: 1.0, defaultBlockNumber: 2500000, defaultGasPriceWei: '100000' },
  [ChainId._324]: {
    gasPriceMultiplier: 1.0,
    defaultBlockNumber: 8000000,
    defaultGasPriceWei: '250000000',
  },
  [ChainId._101]: {
    gasPriceMultiplier: 1.0,
    defaultBlockNumber: 350000000,
    defaultGasPriceWei: '100000000',
  },
  [ChainId._11155111]: {
    gasPriceMultiplier: 1.0,
    defaultBlockNumber: 2500000,
    defaultGasPriceWei: '20000000000',
  },
  [ChainId._196]: { gasPriceMultiplier: 1.0, defaultBlockNumber: 1500000, defaultGasPriceWei: '100000' },
  [ChainId._1301]: { gasPriceMultiplier: 1.0, defaultBlockNumber: 2000000, defaultGasPriceWei: '100000' },
  [ChainId._10143]: { gasPriceMultiplier: 1.0, defaultBlockNumber: 2000000, defaultGasPriceWei: '100000' },
}

const ALL_CHAIN_IDS_SET = new Set(CHAIN_IDS_FOR_QUOTE_CONFIG)

function buildChainOverridesFromDefaults(): {
  gasPriceMultiplierOverrides: Partial<Record<number, number>>
  defaultBlockNumberOverrides: Partial<Record<number, number>>
  defaultGasPriceWeiOverrides: Partial<Record<number, string>>
} {
  const gasPriceMultiplierOverrides: Partial<Record<number, number>> = {}
  const defaultBlockNumberOverrides: Partial<Record<number, number>> = {}
  const defaultGasPriceWeiOverrides: Partial<Record<number, string>> = {}
  for (const [idStr, d] of Object.entries(CHAIN_QUOTE_DEFAULTS)) {
    const id = Number(idStr)
    if (!ALL_CHAIN_IDS_SET.has(id) || d == null) continue
    gasPriceMultiplierOverrides[id] = d.gasPriceMultiplier
    defaultBlockNumberOverrides[id] = d.defaultBlockNumber
    defaultGasPriceWeiOverrides[id] = d.defaultGasPriceWei
  }
  return {
    gasPriceMultiplierOverrides,
    defaultBlockNumberOverrides,
    defaultGasPriceWeiOverrides,
  }
}

const {
  gasPriceMultiplierOverrides,
  defaultBlockNumberOverrides,
  defaultGasPriceWeiOverrides,
} = buildChainOverridesFromDefaults()

// ============================================================================
// 配置类型与生产环境默认值
// ============================================================================

export interface QuoteServiceConfig {
  enableCache: boolean
  cacheTTL: number
  enableDetailedLogging: boolean
  rpcTimeout: number
  fallbackToLocalData: boolean
  fallbackToDefaults: boolean
  baseGasUsage: number
  bridgeGasUsage: number
  additionalGasPerHop: number
  gasPriceMultipliers: Record<number, number>
  defaultBlockNumbers: Record<number, number>
  defaultGasPrices: Record<number, string>
  maxRetries: number
  retryDelay: number
  enableGasEstimation: boolean
  enableTokenInfo: boolean
  enableRouteCache: boolean
  routeCacheTTL: number
  /** 使用链上刷新池时的路由缓存 TTL（ms），短于 routeCacheTTL，保证报价新鲜度 */
  routeCacheTTLLive: number
  maxHops: number
  routeTimeout: number
  context?: Record<string, unknown>
}

/** 生产环境默认：单跳 swap 预估 gas（与主网 Uniswap V2/V3 单笔 swap 量级一致，约 15–20 万） */
const PRODUCTION_BASE_GAS_USAGE = 150000
/** 生产环境默认：桥接发起侧预估 gas（与主流桥合约 initiate 量级一致） */
const PRODUCTION_BRIDGE_GAS_USAGE = 200000
/** 生产环境默认：每增加一跳额外 gas */
const PRODUCTION_ADDITIONAL_GAS_PER_HOP = 50000

/**
 * 默认配置（与生产环境一致）。
 * 链相关字段由 ALL_CHAIN_IDS + 上方三表构建；生产可通过 env 按链覆盖。
 */
export const DEFAULT_QUOTE_SERVICE_CONFIG: QuoteServiceConfig = {
  enableCache: true,
  cacheTTL: CACHE_TTL.QUOTE_SERVICE_CACHE, // 30s，与 CacheTTL 一致
  enableDetailedLogging: false,
  rpcTimeout: 5 * TIME_INTERVALS.SECOND, // 5s
  fallbackToLocalData: true,
  fallbackToDefaults: true,
  baseGasUsage: PRODUCTION_BASE_GAS_USAGE,
  bridgeGasUsage: PRODUCTION_BRIDGE_GAS_USAGE,
  additionalGasPerHop: PRODUCTION_ADDITIONAL_GAS_PER_HOP,
  gasPriceMultipliers: buildRecordFromChainList(
    CHAIN_IDS_FOR_QUOTE_CONFIG,
    1.0,
    gasPriceMultiplierOverrides
  ),
  defaultBlockNumbers: buildRecordFromChainList(
    CHAIN_IDS_FOR_QUOTE_CONFIG,
    0,
    defaultBlockNumberOverrides
  ),
  defaultGasPrices: buildRecordFromChainList(
    CHAIN_IDS_FOR_QUOTE_CONFIG,
    '100000',
    defaultGasPriceWeiOverrides
  ),
  maxRetries: 3,
  retryDelay: TIME_INTERVALS.SECOND, // 1 秒，与 time-helpers 统一
  enableGasEstimation: true,
  enableTokenInfo: true,
  enableRouteCache: true,
  routeCacheTTL: CACHE_TTL.ROUTE_CACHE, // 与 CacheTTL.ROUTE_CACHE 一致（60秒），env 可覆盖
  routeCacheTTLLive: CACHE_TTL.ROUTE_CACHE_LIVE, // 实时池场景 15 秒，env QUOTE_SERVICE_ROUTE_CACHE_TTL_LIVE 可覆盖
  maxHops: 3, // Align with frontend SDK
  routeTimeout: 8 * TIME_INTERVALS.SECOND, // 8 秒，多跳搜索与本地数据源可略长；env QUOTE_SERVICE_ROUTE_TIMEOUT 可覆盖
  context: {},
}

/** 乘数合理范围，避免 env 误配导致异常 */
const MULTIPLIER_MIN = 0.1
const MULTIPLIER_MAX = 10

/**
 * 从 env 应用每链覆盖，使生产环境与链上一致。
 * 仅接受合法值：gas wei 为非负整数串，区块号非负，乘数在 [MULTIPLIER_MIN, MULTIPLIER_MAX]。
 */
function applyProductionChainOverrides(): {
  gasPriceMultipliers: Record<number, number>
  defaultBlockNumbers: Record<number, number>
  defaultGasPrices: Record<number, string>
} {
  const gasPriceMultipliers = { ...DEFAULT_QUOTE_SERVICE_CONFIG.gasPriceMultipliers }
  const defaultBlockNumbers = { ...DEFAULT_QUOTE_SERVICE_CONFIG.defaultBlockNumbers }
  const defaultGasPrices = { ...DEFAULT_QUOTE_SERVICE_CONFIG.defaultGasPrices }
  for (const chainId of CHAIN_IDS_FOR_QUOTE_CONFIG) {
    const id = Number(chainId)
    const gasWei = process.env[`${ENV_PREFIX}DEFAULT_GAS_PRICE_WEI_${id}`]
    if (gasWei !== undefined && gasWei !== '' && /^\d+$/.test(gasWei)) defaultGasPrices[id] = gasWei
    const block = process.env[`${ENV_PREFIX}DEFAULT_BLOCK_NUMBER_${id}`]
    if (block !== undefined && block !== '') {
      const n = parseInt(block, 10)
      if (!Number.isNaN(n) && n >= 0) defaultBlockNumbers[id] = n
    }
    const mult = process.env[`${ENV_PREFIX}GAS_PRICE_MULTIPLIER_${id}`]
    if (mult !== undefined && mult !== '') {
      const m = parseFloat(mult)
      if (!Number.isNaN(m) && m > 0)
        gasPriceMultipliers[id] = Math.max(MULTIPLIER_MIN, Math.min(MULTIPLIER_MAX, m))
    }
  }
  return { gasPriceMultipliers, defaultBlockNumbers, defaultGasPrices }
}

let cachedQuoteServiceConfig: QuoteServiceConfig | null = null

/**
 * 清除配置缓存（用于测试或运行时需重新读取 env 时）。
 */
export function clearQuoteServiceConfigCache(): void {
  cachedQuoteServiceConfig = null
}

/**
 * 从 env 加载配置；结果缓存在进程内，避免每次请求重复解析。
 * 以 DEFAULT_QUOTE_SERVICE_CONFIG 为基；链相关字段可被 env 按链覆盖。
 */
export function loadQuoteServiceConfig(): QuoteServiceConfig {
  if (cachedQuoteServiceConfig) return cachedQuoteServiceConfig
  const chainOverrides = applyProductionChainOverrides()
  let context: Record<string, unknown> = {}
  const contextRaw = process.env[`${ENV_PREFIX}CONTEXT`]
  if (contextRaw !== undefined && contextRaw !== '') {
    const parsed = parseSafe(contextRaw)
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      context = parsed as Record<string, unknown>
    }
  }
  const config: QuoteServiceConfig = {
    enableCache: parseEnvBool(`${ENV_PREFIX}ENABLE_CACHE`, DEFAULT_QUOTE_SERVICE_CONFIG.enableCache),
    cacheTTL: parseEnvInt(`${ENV_PREFIX}CACHE_TTL`, DEFAULT_QUOTE_SERVICE_CONFIG.cacheTTL),
    enableDetailedLogging: process.env[`${ENV_PREFIX}ENABLE_DETAILED_LOGGING`] === 'true',
    rpcTimeout: parseEnvInt(`${ENV_PREFIX}RPC_TIMEOUT`, DEFAULT_QUOTE_SERVICE_CONFIG.rpcTimeout),
    fallbackToLocalData: parseEnvBool(
      `${ENV_PREFIX}FALLBACK_TO_LOCAL_DATA`,
      DEFAULT_QUOTE_SERVICE_CONFIG.fallbackToLocalData
    ),
    fallbackToDefaults: parseEnvBool(
      `${ENV_PREFIX}FALLBACK_TO_DEFAULTS`,
      DEFAULT_QUOTE_SERVICE_CONFIG.fallbackToDefaults
    ),
    baseGasUsage: parseEnvInt(`${ENV_PREFIX}BASE_GAS_USAGE`, DEFAULT_QUOTE_SERVICE_CONFIG.baseGasUsage),
    bridgeGasUsage: parseEnvInt(`${ENV_PREFIX}BRIDGE_GAS_USAGE`, DEFAULT_QUOTE_SERVICE_CONFIG.bridgeGasUsage),
    additionalGasPerHop: parseEnvInt(
      `${ENV_PREFIX}ADDITIONAL_GAS_PER_HOP`,
      DEFAULT_QUOTE_SERVICE_CONFIG.additionalGasPerHop
    ),
    gasPriceMultipliers: chainOverrides.gasPriceMultipliers,
    defaultBlockNumbers: chainOverrides.defaultBlockNumbers,
    defaultGasPrices: chainOverrides.defaultGasPrices,
    maxRetries: parseEnvInt(`${ENV_PREFIX}MAX_RETRIES`, DEFAULT_QUOTE_SERVICE_CONFIG.maxRetries),
    retryDelay: parseEnvInt(`${ENV_PREFIX}RETRY_DELAY`, DEFAULT_QUOTE_SERVICE_CONFIG.retryDelay),
    enableGasEstimation: parseEnvBool(
      `${ENV_PREFIX}ENABLE_GAS_ESTIMATION`,
      DEFAULT_QUOTE_SERVICE_CONFIG.enableGasEstimation
    ),
    enableTokenInfo: parseEnvBool(
      `${ENV_PREFIX}ENABLE_TOKEN_INFO`,
      DEFAULT_QUOTE_SERVICE_CONFIG.enableTokenInfo
    ),
    enableRouteCache: parseEnvBool(
      `${ENV_PREFIX}ENABLE_ROUTE_CACHE`,
      DEFAULT_QUOTE_SERVICE_CONFIG.enableRouteCache
    ),
    routeCacheTTL: parseEnvInt(
      `${ENV_PREFIX}ROUTE_CACHE_TTL`,
      DEFAULT_QUOTE_SERVICE_CONFIG.routeCacheTTL
    ),
    routeCacheTTLLive: parseEnvInt(
      `${ENV_PREFIX}ROUTE_CACHE_TTL_LIVE`,
      DEFAULT_QUOTE_SERVICE_CONFIG.routeCacheTTLLive
    ),
    maxHops: parseEnvInt(`${ENV_PREFIX}MAX_HOPS`, DEFAULT_QUOTE_SERVICE_CONFIG.maxHops),
    routeTimeout: parseEnvInt(`${ENV_PREFIX}ROUTE_TIMEOUT`, DEFAULT_QUOTE_SERVICE_CONFIG.routeTimeout),
    context,
  }
  cachedQuoteServiceConfig = config
  return config
}
