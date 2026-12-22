import { getLogger } from './logger.js'

// 统一配置管理
export class Config {
  // API 配置
  static get apiKey() {
    // 1. 主要 API Key (生产环境)
    if (process.env.UNISWAP_API_KEY) {
      return process.env.UNISWAP_API_KEY;
    }

    // 2. 备用 API Key (开发/测试环境)
    if (process.env.UNISWAP_API_KEY_BACKUP) {
      return process.env.UNISWAP_API_KEY_BACKUP;
    }

    // 3. 公共 API Key (仅用于开发)
    if (process.env.NODE_ENV === 'development') {
      return process.env.UNISWAP_API_KEY_PUBLIC || 'demo-key';
    }

    return null;
  }

  static get graphqlEndpoint() {
    return process.env.REACT_APP_UNISWAP_BASE_API_URL || 'https://interface.gateway.uniswap.org/v1/graphql';
  }

  // 服务器配置
  static get port() {
    return Number(process.env.BACKEND_PORT) || 4000;
  }

  static get nodeEnv() {
    return process.env.NODE_ENV || 'development';
  }

  static get domain() {
    return process.env.DOMAIN || process.env.REACT_APP_DOMAIN || 'http://localhost:3000';
  }

  // 缓存配置
  static get cacheEnabled() {
    return process.env.CACHE_ENABLED !== 'false';
  }

  static get cacheTTL() {
    return Number(process.env.CACHE_TTL) || 3600;
  }

  // 日志配置
  static get logLevel() {
    return process.env.LOG_LEVEL || 'info';
  }

  // 功能开关
  static get features() {
    return {
      mockTrading: process.env.MOCK_TRADING === 'true',
      enableCompression: process.env.ENABLE_COMPRESSION !== 'false',
      enableRateLimit: process.env.ENABLE_RATE_LIMIT !== 'false',
    };
  }

  // 验证配置
  static get validateResponses() {
    return process.env.NODE_ENV === 'development' || process.env.VALIDATE_RESPONSES === 'true';
  }

  // 验证配置
  static validate() {
    const warnings: string[] = [];
    const errors: string[] = [];

    // 检查必要的配置
    if (!this.apiKey && this.nodeEnv === 'production') {
      warnings.push('No API key configured - some features may be limited');
    }

    if (!this.domain) {
      warnings.push('No domain configured - using localhost');
    }

    const log = getLogger()
    log.info('🔧 Configuration loaded:')
    log.info(`   Environment: ${this.nodeEnv}`)
    log.info(`   Port: ${this.port}`)
    log.info(`   Domain: ${this.domain}`)
    log.info(`   API Key: ${this.apiKey ? '✅ Configured' : '❌ Not configured'}`)
    log.info(`   Cache: ${this.cacheEnabled ? '✅ Enabled' : '❌ Disabled'}`)
    log.info(`   GraphQL: ${this.graphqlEndpoint}`)

    if (warnings.length > 0) {
      log.warn('⚠️  Warnings:', { warnings })
    }

    if (errors.length > 0) {
      log.error('❌ Errors:', { errors })
      throw new Error('Configuration validation failed')
    }

    return true;
  }
}
