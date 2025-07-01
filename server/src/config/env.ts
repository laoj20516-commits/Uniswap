import Joi from 'joi';
import dotenv from 'dotenv';

// 加载环境变量
dotenv.config();

// 环境配置验证模式
const envSchema = Joi.object({
  // 基础配置
  NODE_ENV: Joi.string().valid('development', 'production', 'test').default('development'),
  PORT: Joi.number().default(4000),

  // 数据库配置
  DATABASE_URL: Joi.string().required(),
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

  // 安全配置
  SESSION_SECRET: Joi.string().min(32).required(),
  API_KEY: Joi.string().optional(),
  UNISWAP_X_API_KEY: Joi.string().optional(),

  // 域名配置
  DOMAIN: Joi.string().default('http://localhost:3000'),
  REACT_APP_DOMAIN: Joi.string().optional(),

  // 代理配置
  PROXY_API_BASE: Joi.string().default('https://api.1inch.dev'),
  MOCK_TRADING: Joi.boolean().default(false),

  // 日志配置
  LOG_LEVEL: Joi.string().valid('error', 'warn', 'info', 'debug').default('info'),
  LOG_FILE: Joi.string().optional(),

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
}).unknown();

// 验证环境变量
const { error, value: envVars } = envSchema.validate(process.env);

if (error) {
  console.error('❌ 环境配置验证失败:', error.message);
  console.error('💡 请检查 .env 文件配置');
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
  },

  // 安全配置
  security: {
    sessionSecret: envVars.SESSION_SECRET,
    apiKey: envVars.API_KEY,
    uniswapXApiKey: envVars.UNISWAP_X_API_KEY,
  },

  // 域名配置
  domain: envVars.DOMAIN,
  reactAppDomain: envVars.REACT_APP_DOMAIN,

  // 代理配置
  proxy: {
    apiBase: envVars.PROXY_API_BASE,
    mockTrading: envVars.MOCK_TRADING,
  },

  // 日志配置
  logging: {
    level: envVars.LOG_LEVEL,
    file: envVars.LOG_FILE,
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