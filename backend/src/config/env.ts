import Joi from 'joi'
import { isUnitTestRuntime } from 'utilities/src/environment/unitTestRuntime.js'
import { validateIntegratorPortionEnvForStartup } from '../services/quoteService.portion.js'
import { getBootstrapLogger } from '../utils/logger.js'
import { registerAppConfig } from '../utils/loggerConfigRegistry.js'
import { getRepoRootDir } from '../utils/runtimePaths.js'
import { loadRepoEnvDefaultsOnce } from './loadRepoEnvDefaults.js'

void getRepoRootDir()

// 统一只从 repo 根目录 .env.defaults 加载（与 loadRepoEnvDefaultsOnce / index loadEnvWithTier 同路径）
// 各服务 *Config 的布尔 env：parseServiceEnvBool（backend/src/services/config/parseServiceEnvBool.ts），不在此 Joi 枚举。
loadRepoEnvDefaultsOnce()

// 环境配置验证模式
const envSchema = Joi.object({
  // 基础配置
  NODE_ENV: Joi.string().valid('development', 'production', 'test').default('development'),
  /** 与 CRA 共用 .env.defaults 时通常为 webpack 端口（如 3000），勿当作 Express 监听端口 */
  PORT: Joi.number().default(3000),
  /** 后端 HTTP 监听端口（与 apps/web 的 PORT 分离） */
  BACKEND_PORT: Joi.number().default(4000),

  // 数据库配置（可选，因为 Trading API 和 GraphQL 不需要数据库）
  DATABASE_URL: Joi.string().optional(),
  DATABASE_HOST: Joi.string().default('localhost'),
  DATABASE_PORT: Joi.number().default(5432),
  DATABASE_USERNAME: Joi.string().default('postgres'),
  DATABASE_PASSWORD: Joi.string().default(''),
  DATABASE_NAME: Joi.string().default('uniswap'),

  // Redis 配置
  REDIS_HOST: Joi.string().default('127.0.0.1'),
  REDIS_PORT: Joi.number().default(6379),
  REDIS_PASSWORD: Joi.string().optional(),
  REDIS_DB: Joi.number().default(0),
  // Redis 缓存启用开关（默认关闭，需要显式启用）
  REDIS_CACHE_ENABLED: Joi.string().valid('true', 'false', '1', '0').optional(),
  // 兼容旧的环境变量名
  REDIS_ENABLED: Joi.string().valid('true', 'false', '1', '0').optional(),

  // 安全配置（SESSION_SECRET 可选，因为不再使用 session）
  SESSION_SECRET: Joi.string().min(32).optional().default('dev-secret'),
  API_KEY: Joi.string().optional(),
  UNISWAP_X_API_KEY: Joi.string().optional(),
  // Uniswap Delegation 地址（用于钱包授权等功能）
  // Official Calibur impl — see packages/uniswap/src/constants/caliburDeployments.ts + env
  UNISWAP_DELEGATION_ADDRESS: Joi.string()
    .pattern(/^0x[0-9a-fA-F]{40}$/)
    .default('0x000000009B1D0aF20D8C6d0A44e162d11F9b8f00'),

  // 域名配置
  DOMAIN: Joi.string().default('http://localhost:3000'),
  REACT_APP_DOMAIN: Joi.string().optional(),

  // 代理配置
  PROXY_API_BASE: Joi.string().default('https://api.1inch.dev'),
  MOCK_TRADING: Joi.boolean().default(false),
  // 宿主机 HTTP/HTTPS 代理（供 download:landing-seadn 等脚本访问 i.seadn.io）；可选，留空则不使用
  HTTPS_PROXY: Joi.string().allow('').optional(),

  // 日志配置
  LOG_LEVEL: Joi.string().valid('error', 'warn', 'info', 'http', 'debug').default('info'),
  LOG_FILE: Joi.string().optional(),
  // 详细日志模式（用于调试和诊断）
  VERBOSE_LOGS: Joi.boolean().default(false),
  /** 超过该耗时的 HTTP 请求在 access 日志里额外打 Slow Request Detected（GraphQL/RPC 常 >1s） */
  SLOW_HTTP_WARNING_THRESHOLD_MS: Joi.number().min(200).max(120000).default(5000),

  // Feature flags
  // 自动添加缺失的 token 到 localTokens.json（后台异步队列处理）
  AUTO_ADD_MISSING_TOKENS: Joi.boolean().default(false),

  // 监控配置
  ENABLE_METRICS: Joi.boolean().default(true),
  METRICS_PORT: Joi.number().default(9090),

  // 缓存配置
  CACHE_TTL: Joi.number().default(3600), // 1小时
  STATIC_CACHE_TTL: Joi.number().default(31536000), // 1年

  // 限流配置
  RATE_LIMIT_WINDOW_MS: Joi.number().default(900000), // 15分钟
  RATE_LIMIT_MAX_REQUESTS: Joi.number().default(100),

  // 压缩配置
  ENABLE_COMPRESSION: Joi.boolean().default(true),
  COMPRESSION_LEVEL: Joi.number().min(1).max(9).default(6),

  // FeeData 外部 API 配置
  FEEDATA_EXTERNAL_API_ENABLED: Joi.boolean().default(true),
  // FEEDATA_EXTERNAL_API_URL 是可选的，允许空字符串（如果未配置）
  FEEDATA_EXTERNAL_API_URL: Joi.alternatives()
    .try(Joi.string().uri(), Joi.string().allow(''))
    .optional(),
  FEEDATA_EXTERNAL_API_KEY: Joi.string().allow('').optional(),
  /** 自建适配/BFF 基址：优先于此发请求（POST JSON），由适配层转 Blockaid 等并返回统一 JSON */
  FEEDATA_ADAPTER_URL: Joi.alternatives()
    .try(Joi.string().uri(), Joi.string().allow(''))
    .optional(),
  /** 仅请求 FEEDATA_ADAPTER_URL 时使用的 Bearer（可与 FEEDATA_EXTERNAL_API_KEY 不同） */
  FEEDATA_ADAPTER_API_KEY: Joi.string().allow('').optional(),
  /** 注册 POST /v1/fee-data-adapter/token-fees 本地参考 BFF（开发联调） */
  FEEDATA_ADAPTER_REFERENCE_ENABLED: Joi.string().valid('true', 'false', '1', '0').optional(),
  /**
   * generic_get：GET ?chain=&token=（旧行为）
   * proxy_json：POST { chain, chainId, address, token }，响应经 normalize（支持 feeData / blockaidFees 小数费率等）
   * 留空且设置了 FEEDATA_ADAPTER_URL 时默认 proxy_json
   */
  FEEDATA_EXTERNAL_MODE: Joi.string()
    .valid('generic_get', 'proxy_json', 'post_json', 'adapter', 'get', '')
    .optional(),
  FEEDATA_EXTERNAL_TIMEOUT_MS: Joi.number().min(1000).max(60000).optional(),
  /** 本地与外部 API 均无 FeeData 时返回 0 bps 兜底（开发体验；生产慎用） */
  FEEDATA_MISSING_USE_BENIGN_DEFAULT: Joi.string().valid('true', 'false', '1', '0').optional(),

  /**
   * 参考 BFF（/v1/fee-data-adapter/token-fees）内嵌 Blockaid：POST https://api.blockaid.io/v0/token/scan
   * 与 blockaid-client-go 一致；密钥用 X-API-Key，勿暴露给浏览器。
   */
  BLOCKAID_API_KEY: Joi.string().allow('').optional(),
  /** Go SDK 默认环境名；未设 BLOCKAID_API_KEY 时回退 */
  BLOCKAID_CLIENT_API_KEY: Joi.string().allow('').optional(),
  BLOCKAID_BASE_URL: Joi.alternatives().try(Joi.string().uri(), Joi.string().allow('')).optional(),
  /** 设为 false/0 时参考路由不调用 Blockaid（仅 echo / stub） */
  FEEDATA_ADAPTER_BLOCKAID_ENABLED: Joi.string().valid('true', 'false', '1', '0').optional(),

  /** 为 true 时 token prefetch 始终跳过 Token 缓存检查并 batch 拉基础数据（旧行为，负载高） */
  PREFETCH_TOKEN_BASIC_FORCE: Joi.string().valid('true', 'false', '1', '0').optional(),

  // ProtectionInfo 外部 API 配置（Blockaid、Token Sniffer 等安全检测）
  PROTECTION_EXTERNAL_API_ENABLED: Joi.boolean().default(true),
  PROTECTION_EXTERNAL_API_URL: Joi.alternatives()
    .try(Joi.string().uri(), Joi.string().allow(''))
    .optional(),
  PROTECTION_EXTERNAL_API_KEY: Joi.string().allow('').optional(),
  PROTECTION_EXTERNAL_API_TIMEOUT: Joi.number().min(1000).max(30000).default(5000),

  // Rewards API 配置
  REWARDS_API_ENABLED: Joi.boolean().default(true),
  REWARDS_API_URL: Joi.string().uri().optional().default('https://api.uniswap.org/v2'),
  REWARDS_API_TIMEOUT: Joi.number().default(10000), // 10秒超时

  // CoinGecko API 配置
  // COINGECKO_API_KEY 是可选的，使用 API key 可以提高速率限制（免费层：30 calls/minute, 10,000 calls/month）
  // 获取 API key: https://www.coingecko.com/en/api
  COINGECKO_API_KEY: Joi.string().allow('').optional(),

  // 默认原生代币价格（保留配置项）。当前未使用：convert/quote 均按实际计算（getBundle、getPriceInUsdFromChainAndAddress），无兜底。
  DEFAULT_NATIVE_TOKEN_PRICE_USD: Joi.number().min(0).default(1000),

  // The Graph Subgraph 配置
  // THEGRAPH_API_KEY 是可选的，因为 API key 可能已经嵌入在 UNISWAP_V3_SUBGRAPH_URL 中
  THEGRAPH_API_KEY: Joi.string().allow('').optional(),
  // Subgraph URLs 都是可选的，允许空字符串（如果未配置）或有效的 URI
  UNISWAP_V3_SUBGRAPH_URL: Joi.alternatives()
    .try(Joi.string().uri(), Joi.string().allow(''))
    .optional(),
  UNISWAP_V2_SUBGRAPH_URL: Joi.alternatives()
    .try(Joi.string().uri(), Joi.string().allow(''))
    .optional(),
  UNISWAP_V4_SUBGRAPH_URL: Joi.alternatives()
    .try(Joi.string().uri(), Joi.string().allow(''))
    .optional(),

  /** POST /api/quote：alpha-router（默认，SOR）| local（兜底 generateQuote）| proxy-official（转发官方 URA） */
  UNIFIED_ROUTING_QUOTE_PROVIDER: Joi.string()
    .valid('local', 'proxy-official', 'proxy', 'alpha-router', 'alpha', 'sor', '')
    .optional()
    .allow(''),
  /** 官方 Unified Routing 报价 URL（POST JSON，与 apps/web slice 请求体一致）；空字符串等同未设，用代码默认 */
  UNIFIED_ROUTING_OFFICIAL_QUOTE_URL: Joi.alternatives()
    .try(Joi.string().uri(), Joi.string().allow(''))
    .optional(),
  UNIFIED_ROUTING_QUOTE_PROXY_TIMEOUT_MS: Joi.number().min(1000).max(120000).optional(),
  UNIFIED_ROUTING_QUOTE_FALLBACK_PROVIDER: Joi.string()
    .valid('local', 'alpha-router', 'alpha', 'sor', '')
    .optional()
    .allow(''),
  UNIFIED_ROUTING_OFFICIAL_TRADING_API_BASE: Joi.alternatives()
    .try(Joi.string().uri(), Joi.string().allow(''))
    .optional(),
  UNIFIED_ROUTING_OFFICIAL_TRADING_QUOTE_URL: Joi.alternatives()
    .try(Joi.string().uri(), Joi.string().allow(''))
    .optional(),
  UNIFIED_ROUTING_OFFICIAL_INDICATIVE_QUOTE_URL: Joi.alternatives()
    .try(Joi.string().uri(), Joi.string().allow(''))
    .optional(),

  /** ConnectRPC 未实现端点转发上游（http-proxy target，仅 origin；与前端 apiBaseUrlV2 同源不含 /v2 路径） */
  CONNECT_RPC_PRODUCTION_GATEWAY_URL: Joi.alternatives()
    .try(Joi.string().uri(), Joi.string().allow(''))
    .optional(),

  /**
   * EmbeddedWallet Unary 转发上游 base（无尾斜杠），默认 `{CONNECT_RPC_PRODUCTION_GATEWAY_URL}/v2`。
   * 直连 Evervault 时设为 Evervault origin（路径仍为 `uniswap.embeddedwallet.v1.EmbeddedWalletService/...`）。
   */
  EMBEDDED_WALLET_CONNECT_UPSTREAM_BASE: Joi.alternatives()
    .try(Joi.string().uri(), Joi.string().allow(''))
    .optional(),

  /**
   * 转发 EmbeddedWallet 到上游时使用的 Origin（无尾斜杠），用于对齐 Reown/网关注册的 HTTPS 站点（如 https://app.uniswap.org），减轻 localhost 的 ACCESS_DENIED。
   */
  EMBEDDED_WALLET_UPSTREAM_FORWARD_ORIGIN: Joi.alternatives()
    .try(Joi.string().uri(), Joi.string().allow(''))
    .optional(),
  /** 可选；不设且已设 FORWARD_ORIGIN 时 Referer 默认为 `{FORWARD_ORIGIN}/` */
  EMBEDDED_WALLET_UPSTREAM_FORWARD_REFERER: Joi.alternatives()
    .try(Joi.string().uri(), Joi.string().allow(''))
    .optional(),
  /** 覆盖 `REACT_APP_REOWN_CLIENT_ID` 写入上游 `X-Reown-Client-Id`（仅后端转发用） */
  EMBEDDED_WALLET_UPSTREAM_REOWN_CLIENT_ID: Joi.string().allow('').optional(),

  /** true/1/yes：EmbeddedWallet Unary 由本地桩处理，不请求 `EMBEDDED_WALLET_CONNECT_UPSTREAM_BASE` */
  EMBEDDED_WALLET_LOCAL_STUB: Joi.string().valid('true', 'false', '1', '0', 'yes', '').optional(),
  /** 覆盖 WebAuthn rpId（不设则从请求 Origin 解析 hostname） */
  EMBEDDED_WALLET_LOCAL_RP_ID: Joi.string().allow('').optional(),
  /** CreateWallet 返回的固定地址（不设则从 credential id 派生确定性地址） */
  EMBEDDED_WALLET_LOCAL_STUB_WALLET_ADDRESS: Joi.string().allow('').optional(),
  /** 本地桩链上签名用私钥（hex）；不设则使用 Anvil 默认账户 #0 私钥 */
  EMBEDDED_WALLET_LOCAL_ANVIL_PRIVATE_KEY: Joi.string().allow('').optional(),
  /** Unitags 本地实现（/api/unitags）；启用后不转发 Cloudflare Gateway */
  UNITAGS_USE_LOCAL: Joi.string().valid('true', 'false', '1', '0', 'yes', '').optional(),
  /**
   * Scantastic：`true` 时 `/v2/scantastic` + `/api/scantastic` 走本地完整会话桩
   *（uuid / blob / otp-state / otp）。`false` 时代理 scantastic.interface.gateway。
   */
  SCANTASTIC_LOCAL_STUB: Joi.string().valid('true', 'false', '1', '0', 'yes', '').optional(),
  /** 本地桩会话持久化文件（默认 backend/.local/scantastic-local-stub.json） */
  SCANTASTIC_LOCAL_STUB_STORE_PATH: Joi.string().allow('').optional(),
  /** 可选 HMAC secret；未设置时生成 32 bytes 并写入 STORE_PATH.hmac-key（OTP 明文永不落盘） */
  SCANTASTIC_LOCAL_STUB_HMAC_SECRET: Joi.string().min(32).allow('').optional(),
  /** 本地生成的 HMAC key 文件路径覆盖 */
  SCANTASTIC_LOCAL_STUB_HMAC_SECRET_PATH: Joi.string().allow('').optional(),
  /**
   * 本地桩是否强制创建会话 IP 与 POST /blob IP 一致（生产网关行为）。
   * 默认关闭：模拟器/扩展源 IP 不同会导致本地必挂。
   */
  SCANTASTIC_ENFORCE_IP_MATCH: Joi.string().valid('true', 'false', '1', '0', 'yes', '').optional(),
  /** 覆盖转发到 scantastic 上游的 Origin（无尾斜杠；可为 chrome-extension://…） */
  SCANTASTIC_UPSTREAM_FORWARD_ORIGIN: Joi.string().allow('').optional(),
  SCANTASTIC_UPSTREAM_FORWARD_REFERER: Joi.string().allow('').optional(),
  /**
   * `/api/gating` 使用本地 statsig.ts（不代理 gating.interface.gateway.uniswap.org）。
   * 未设置时 development 默认为 true；生产对齐请设 GATING_USE_LOCAL=0 并配置 Statsig Client SDK Key。
   */
  GATING_USE_LOCAL: Joi.string().valid('true', 'false', '1', '0', 'yes', 'no', '').optional(),
  /** 可选初始映射：JSON object，key=address, value=username */
  UNITAGS_LOCAL_SEED_JSON: Joi.string().allow('').optional(),
  /** Unitags 本地持久化文件（绝对路径或相对 backend 根）；不设则 `backend/data/unitags-local.json` */
  UNITAGS_LOCAL_PERSIST_FILE: Joi.string().allow('').optional(),

  /**
   * Token 价史 / OHLC：本地 historicalPrice 点数不足时回退 Uniswap interface GraphQL（与 app 同源）。
   * 设 TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED=true 且未配 URL 时，默认 https://graphql.interface.gateway.uniswap.org/v1/graphql
   */
  TOKEN_MARKET_UPSTREAM_GRAPHQL_URL: Joi.alternatives()
    .try(Joi.string().uri(), Joi.string().allow(''))
    .optional(),
  TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED: Joi.string().valid('true', 'false', '1', '0').optional(),
  TOKEN_MARKET_UPSTREAM_MIN_POINTS: Joi.number().integer().min(0).max(2000).optional(),
  TOKEN_MARKET_UPSTREAM_ORIGIN: Joi.alternatives()
    .try(Joi.string().uri(), Joi.string().allow(''))
    .optional(),
  /** When true, upstream gateway enrichments are merged into historicalPrice.json (dev closed loop). */
  TOKEN_MARKET_PERSIST_UPSTREAM_TO_LOCAL: Joi.string().valid('true', 'false', '1', '0').optional(),

  /**
   * 允许 POST /v1/interface-data-api/forward 将镜像中的 operation 转发到官方 interface GraphQL。
   * URL / Origin 与 TOKEN_MARKET_UPSTREAM_* 共用；未配 URL 且开启时默认官方 graphql.interface.gateway。
   */
  INTERFACE_DATA_API_FORWARD_ENABLED: Joi.string().valid('true', 'false', '1', '0').optional(),
  INTERFACE_DATA_API_FORWARD_TIMEOUT_MS: Joi.number().integer().min(1000).max(120000).optional(),
}).unknown()

// 验证环境变量
const { error, value: envVars } = envSchema.validate(process.env)

if (error) {
  const bootLog = getBootstrapLogger()
  bootLog.error(`❌ 环境配置验证失败: ${error.message}`)
  bootLog.error('💡 请检查 .env.defaults 文件配置')
  process.exit(1)
}

// CLASSIC 报价 integrator portion（QUOTE_SERVICE_*）；STRICT 模式下配置非法则拒绝启动
const integratorPortionValidation = validateIntegratorPortionEnvForStartup()
if (!integratorPortionValidation.ok) {
  getBootstrapLogger().error(
    `❌ QUOTE_SERVICE integrator portion 配置无效:\n${integratorPortionValidation.errors.join(
      '\n',
    )}`,
  )
  process.exit(1)
}
for (const w of integratorPortionValidation.warnings) {
  getBootstrapLogger().warn(`⚠️ quoteService integrator portion: ${w}`)
}

// 导出验证后的环境变量
export const config = {
  // 基础配置
  NODE_ENV: envVars.NODE_ENV,
  PORT: envVars.PORT,
  BACKEND_PORT: envVars.BACKEND_PORT,
  IS_PRODUCTION: envVars.NODE_ENV === 'production',
  IS_DEVELOPMENT: envVars.NODE_ENV === 'development',

  // 数据库配置
  database: {
    url: envVars.DATABASE_URL,
    host: envVars.DATABASE_HOST,
    port: envVars.DATABASE_PORT,
    username: envVars.DATABASE_USERNAME,
    password: envVars.DATABASE_PASSWORD,
    name: envVars.DATABASE_NAME,
  },

  // Redis 配置
  redis: {
    host: envVars.REDIS_HOST,
    port: envVars.REDIS_PORT,
    password: envVars.REDIS_PASSWORD,
    db: envVars.REDIS_DB,
    // ✅ 优先使用 REDIS_CACHE_ENABLED，兼容 REDIS_ENABLED
    enabled:
      envVars.REDIS_CACHE_ENABLED === '1' ||
      envVars.REDIS_CACHE_ENABLED === 'true' ||
      envVars.REDIS_ENABLED === '1' ||
      envVars.REDIS_ENABLED === 'true',
  },

  // 安全配置
  security: {
    sessionSecret: envVars.SESSION_SECRET,
    apiKey: envVars.API_KEY,
    uniswapXApiKey: envVars.UNISWAP_X_API_KEY,
    uniswapDelegationAddress: envVars.UNISWAP_DELEGATION_ADDRESS,
  },

  // 域名配置
  domain: envVars.DOMAIN,
  reactAppDomain: envVars.REACT_APP_DOMAIN,

  // 代理配置
  proxy: {
    apiBase: envVars.PROXY_API_BASE,
    mockTrading: envVars.MOCK_TRADING,
    /** 宿主机代理 URL（如 http://127.0.0.1:1080），供脚本访问 i.seadn.io；未设则用 process.env.HTTPS_PROXY */
    httpsProxy: envVars.HTTPS_PROXY || process.env.HTTPS_PROXY || '',
  },

  // 日志配置
  logging: {
    level: envVars.LOG_LEVEL,
    file: envVars.LOG_FILE,
    verbose: envVars.VERBOSE_LOGS,
    slowHttpWarningThresholdMs: envVars.SLOW_HTTP_WARNING_THRESHOLD_MS,
  },

  // 功能开关
  features: {
    autoAddMissingTokens: envVars.AUTO_ADD_MISSING_TOKENS,
  },

  // 监控配置
  metrics: {
    enabled: envVars.ENABLE_METRICS,
    port: envVars.METRICS_PORT,
  },

  // 缓存配置
  cache: {
    ttl: envVars.CACHE_TTL,
    staticTtl: envVars.STATIC_CACHE_TTL,
  },

  // 限流配置
  rateLimit: {
    windowMs: envVars.RATE_LIMIT_WINDOW_MS,
    maxRequests: envVars.RATE_LIMIT_MAX_REQUESTS,
  },

  // 压缩配置
  compression: {
    enabled: envVars.ENABLE_COMPRESSION,
    level: envVars.COMPRESSION_LEVEL,
  },

  // FeeData 外部 API 配置
  feeData: {
    externalApiEnabled: envVars.FEEDATA_EXTERNAL_API_ENABLED,
    externalApiUrl: envVars.FEEDATA_EXTERNAL_API_URL,
    externalApiKey: envVars.FEEDATA_EXTERNAL_API_KEY,
    adapterUrl:
      typeof envVars.FEEDATA_ADAPTER_URL === 'string' ? envVars.FEEDATA_ADAPTER_URL.trim() : '',
    adapterApiKey:
      typeof envVars.FEEDATA_ADAPTER_API_KEY === 'string' &&
      envVars.FEEDATA_ADAPTER_API_KEY.length > 0
        ? envVars.FEEDATA_ADAPTER_API_KEY
        : undefined,
    adapterReferenceEnabled:
      envVars.FEEDATA_ADAPTER_REFERENCE_ENABLED === 'true' ||
      envVars.FEEDATA_ADAPTER_REFERENCE_ENABLED === '1',
    externalMode: envVars.FEEDATA_EXTERNAL_MODE ?? '',
    externalTimeoutMs: envVars.FEEDATA_EXTERNAL_TIMEOUT_MS ?? 5000,
    missingUseBenignDefault:
      envVars.FEEDATA_MISSING_USE_BENIGN_DEFAULT === 'true' ||
      envVars.FEEDATA_MISSING_USE_BENIGN_DEFAULT === '1',
    blockaidApiKey: (() => {
      const a = typeof envVars.BLOCKAID_API_KEY === 'string' ? envVars.BLOCKAID_API_KEY.trim() : ''
      const b =
        typeof envVars.BLOCKAID_CLIENT_API_KEY === 'string'
          ? envVars.BLOCKAID_CLIENT_API_KEY.trim()
          : ''
      return a || b || ''
    })(),
    blockaidBaseUrl: (() => {
      const raw =
        typeof envVars.BLOCKAID_BASE_URL === 'string' ? envVars.BLOCKAID_BASE_URL.trim() : ''
      return raw || 'https://api.blockaid.io'
    })(),
    adapterBlockaidEnabled:
      envVars.FEEDATA_ADAPTER_BLOCKAID_ENABLED !== 'false' &&
      envVars.FEEDATA_ADAPTER_BLOCKAID_ENABLED !== '0',
  },

  // ProtectionInfo 外部 API 配置
  protection: {
    externalApiEnabled: envVars.PROTECTION_EXTERNAL_API_ENABLED,
    externalApiUrl: envVars.PROTECTION_EXTERNAL_API_URL,
    externalApiKey: envVars.PROTECTION_EXTERNAL_API_KEY,
    externalApiTimeout: envVars.PROTECTION_EXTERNAL_API_TIMEOUT,
  },

  // Rewards API 配置
  rewards: {
    apiEnabled: envVars.REWARDS_API_ENABLED,
    apiUrl: envVars.REWARDS_API_URL,
    apiTimeout: envVars.REWARDS_API_TIMEOUT,
  },

  // CoinGecko API 配置
  coingecko: {
    apiKey: envVars.COINGECKO_API_KEY,
  },

  // 默认值（当前未使用：convert/quote 无兜底，全部按实际计算）
  defaults: {
    defaultNativeTokenPriceUSD: envVars.DEFAULT_NATIVE_TOKEN_PRICE_USD,
  },

  /** Unified Routing POST /api/quote 模式（见 UNIFIED_ROUTING_QUOTE_PROVIDER；未设时默认 alpha-router） */
  unifiedRoutingQuote: {
    provider: (envVars.UNIFIED_ROUTING_QUOTE_PROVIDER || 'alpha-router').trim() || 'alpha-router',
    /** 与 apps/web 一致：报价路径恒为 base + `/quote`（见 slice）；本默认按「base 含 /api」对齐本地 http://127.0.0.1:4000/api + /quote */
    officialQuoteUrl:
      (envVars.UNIFIED_ROUTING_OFFICIAL_QUOTE_URL || '').trim() ||
      'https://interface.gateway.uniswap.org/api/quote',
    proxyTimeoutMs: envVars.UNIFIED_ROUTING_QUOTE_PROXY_TIMEOUT_MS ?? 8_000,
  },

  /** ConnectRPC /v2 未命中时转发目标（见 routes/connectrpc/proxy.ts） */
  connectRpcProxy: {
    productionGatewayUrl: (() => {
      const raw = (envVars.CONNECT_RPC_PRODUCTION_GATEWAY_URL || '').trim()
      const base = raw || 'https://interface.gateway.uniswap.org'
      return base.replace(/\/$/, '')
    })(),
  },

  /** TokenMarket 价史：上游 GraphQL 回退（见 tokenMarketService、upstreamTokenPriceGateway.ts）；测试环境强制关闭以免 Jest 读 .env.defaults 后误连外网 */
  tokenMarketUpstream: {
    fallbackEnabled:
      envVars.NODE_ENV !== 'test' &&
      (envVars.TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED === 'true' ||
        envVars.TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED === '1'),
    graphqlUrl: (() => {
      if (envVars.NODE_ENV === 'test') {
        return ''
      }
      const raw = (envVars.TOKEN_MARKET_UPSTREAM_GRAPHQL_URL || '').trim()
      const enabled =
        envVars.TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED === 'true' ||
        envVars.TOKEN_MARKET_UPSTREAM_FALLBACK_ENABLED === '1'
      if (raw) {
        return raw.replace(/\/$/, '')
      }
      if (enabled) {
        return 'https://graphql.interface.gateway.uniswap.org/v1/graphql'
      }
      return ''
    })(),
    minPoints:
      typeof envVars.TOKEN_MARKET_UPSTREAM_MIN_POINTS === 'number' &&
      Number.isFinite(envVars.TOKEN_MARKET_UPSTREAM_MIN_POINTS)
        ? envVars.TOKEN_MARKET_UPSTREAM_MIN_POINTS
        : 40,
    origin: (envVars.TOKEN_MARKET_UPSTREAM_ORIGIN || '').trim() || 'https://app.uniswap.org',
    persistUpstreamToLocal: (() => {
      if (envVars.NODE_ENV === 'test') {
        return false
      }
      const raw = (envVars.TOKEN_MARKET_PERSIST_UPSTREAM_TO_LOCAL || '').trim().toLowerCase()
      if (raw === 'true' || raw === '1') {
        return true
      }
      if (raw === 'false' || raw === '0') {
        return false
      }
      return envVars.NODE_ENV === 'development'
    })(),
  },

  /** 镜像 GraphQL 转发（见 routes/interfaceDataApiForward.ts）；测试环境由服务内 readInterfaceDataApiForwardEnv 强制关闭 */
  interfaceDataApiForward: {
    enabled:
      envVars.NODE_ENV !== 'test' &&
      (envVars.INTERFACE_DATA_API_FORWARD_ENABLED === 'true' ||
        envVars.INTERFACE_DATA_API_FORWARD_ENABLED === '1'),
    timeoutMs:
      typeof envVars.INTERFACE_DATA_API_FORWARD_TIMEOUT_MS === 'number' &&
      Number.isFinite(envVars.INTERFACE_DATA_API_FORWARD_TIMEOUT_MS)
        ? envVars.INTERFACE_DATA_API_FORWARD_TIMEOUT_MS
        : 18_000,
  },
} as const

// 类型导出
export type Config = typeof config

registerAppConfig(config)

// 开发环境配置检查（tsx 一次性脚本可设 BACKEND_CLI_QUIET_STARTUP=1 跳过，避免刷屏）
const backendCliQuietStartup =
  process.env.BACKEND_CLI_QUIET_STARTUP === '1' || process.env.BACKEND_CLI_QUIET_STARTUP === 'true'
if (config.IS_DEVELOPMENT && !backendCliQuietStartup) {
  getBootstrapLogger().info('🔧 开发环境配置', {
    NODE_ENV: config.NODE_ENV,
    PORT: config.PORT,
    BACKEND_PORT: config.BACKEND_PORT,
    DATABASE_HOST: config.database.host,
    REDIS_HOST: config.redis.host,
    DOMAIN: config.domain,
  })
}

// 生产环境配置检查（Jest worker 内跳过：允许 NODE_ENV=production 的 resetModules 用例）
if (config.IS_PRODUCTION && !isUnitTestRuntime()) {
  getBootstrapLogger().info('🚀 生产环境配置', {
    NODE_ENV: config.NODE_ENV,
    BACKEND_PORT: config.BACKEND_PORT,
    ENABLE_METRICS: config.metrics.enabled,
    ENABLE_COMPRESSION: config.compression.enabled,
  })

  // 生产环境必须配置项检查
  if (!config.security.sessionSecret || config.security.sessionSecret === 'dev-secret') {
    getBootstrapLogger().error('❌ 生产环境必须配置安全的 SESSION_SECRET')
    process.exit(1)
  }
}
