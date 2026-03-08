import Joi from 'joi';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
import fs from 'fs';

// 获取当前文件的目录（ESM 模块）
// 注意：在 Jest + ts-jest 的测试环境中，ts-jest 的编译选项可能不是 ESM 模块，
// 会对 `import.meta` 报 TS1343 错误。这里通过 ts-ignore 避免类型检查错误，
// 实际运行时在 Node ESM 环境中仍然可以正常使用 import.meta.url。
// 另外，在 Jest 环境中，__filename 可能已经被声明，所以使用不同的变量名。
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore -- 允许在非 ESM 编译配置下通过类型检查（主要针对测试环境）
const currentFilename = fileURLToPath(import.meta.url);
const currentDirname = dirname(currentFilename);

// 统一加载环境变量
// 优先级：process.env > .env > .env.defaults
// 1. 首先从 .env.defaults 加载（项目根目录）
const defaultsPath = resolve(currentDirname, '../../.env.defaults');
if (fs.existsSync(defaultsPath)) {
  dotenv.config({ path: defaultsPath, override: false });
}

// 2. 然后从 .env 加载（如果存在，会覆盖 .env.defaults 的值）
// dotenv 默认不会覆盖已存在的环境变量，所以 .env 中的值会覆盖 .env.defaults
const envPath = resolve(currentDirname, '../.env');
if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath, override: false });
}

// 环境配置验证模式
const envSchema = Joi.object({
  // 基础配置
  NODE_ENV: Joi.string().valid('development', 'production', 'test').default('development'),
  PORT: Joi.number().default(4000),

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
  // 默认值与前端 packages/uniswap/src/constants/addresses.ts 中的 UNISWAP_DELEGATION_ADDRESS 保持一致
  // 可以通过环境变量 UNISWAP_DELEGATION_ADDRESS 覆盖
  UNISWAP_DELEGATION_ADDRESS: Joi.string()
    .pattern(/^0x[0-9a-fA-F]{40}$/)
    .default('0x227380efd3392EC33cf148Ade5e0a89D33121814'),

  // 域名配置
  DOMAIN: Joi.string().default('http://localhost:3000'),
  REACT_APP_DOMAIN: Joi.string().optional(),

  // 代理配置
  PROXY_API_BASE: Joi.string().default('https://api.1inch.dev'),
  MOCK_TRADING: Joi.boolean().default(false),
  // 宿主机 HTTP/HTTPS 代理（供 download:landing-seadn 等脚本访问 i.seadn.io）；可选，留空则不使用
  HTTPS_PROXY: Joi.string().allow('').optional(),

  // 日志配置
  LOG_LEVEL: Joi.string().valid('error', 'warn', 'info', 'debug').default('info'),
  LOG_FILE: Joi.string().optional(),
  // 详细日志模式（用于调试和诊断）
  VERBOSE_LOGS: Joi.boolean().default(false),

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
  FEEDATA_EXTERNAL_API_URL: Joi.alternatives().try(
    Joi.string().uri(),
    Joi.string().allow('')
  ).optional(),
  FEEDATA_EXTERNAL_API_KEY: Joi.string().allow('').optional(),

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
  UNISWAP_V3_SUBGRAPH_URL: Joi.alternatives().try(
    Joi.string().uri(),
    Joi.string().allow('')
  ).optional(),
  UNISWAP_V2_SUBGRAPH_URL: Joi.alternatives().try(
    Joi.string().uri(),
    Joi.string().allow('')
  ).optional(),
  UNISWAP_V4_SUBGRAPH_URL: Joi.alternatives().try(
    Joi.string().uri(),
    Joi.string().allow('')
  ).optional(),
}).unknown();

// 验证环境变量
const { error, value: envVars } = envSchema.validate(process.env);

if (error) {
  console.error('❌ 环境配置验证失败:', error.message);
  console.error('💡 请检查 .env.defaults 或 .env 文件配置');
  process.exit(1);
}

// 导出验证后的环境变量
export const config = {
  // 基础配置
  NODE_ENV: envVars.NODE_ENV,
  PORT: envVars.PORT,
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
    enabled: (envVars.REDIS_CACHE_ENABLED === '1' || envVars.REDIS_CACHE_ENABLED === 'true') ||
            (envVars.REDIS_ENABLED === '1' || envVars.REDIS_ENABLED === 'true'),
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
} as const;

// 类型导出
export type Config = typeof config;

// 开发环境配置检查
if (config.IS_DEVELOPMENT) {
  console.log('🔧 开发环境配置:', {
    NODE_ENV: config.NODE_ENV,
    PORT: config.PORT,
    DATABASE_HOST: config.database.host,
    REDIS_HOST: config.redis.host,
    DOMAIN: config.domain,
  });
}

// 生产环境配置检查
if (config.IS_PRODUCTION) {
  console.log('🚀 生产环境配置:', {
    NODE_ENV: config.NODE_ENV,
    PORT: config.PORT,
    ENABLE_METRICS: config.metrics.enabled,
    ENABLE_COMPRESSION: config.compression.enabled,
  });

  // 生产环境必须配置项检查
  if (!config.security.sessionSecret || config.security.sessionSecret === 'dev-secret') {
    console.error('❌ 生产环境必须配置安全的 SESSION_SECRET');
    process.exit(1);
  }
}
