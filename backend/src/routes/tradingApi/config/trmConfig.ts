/**
 * TRM Configuration
 *
 * Configuration for TRM (Token Risk Management) services including
 * external API integration, chain-specific risk databases, and on-chain analysis.
 */

import { ChainId } from '../../../types/tradingApi.js'
import { getEnvOverrideRpcUrl } from '../../../utils/rpcConfig.js'
import { parseServiceEnvBool } from '../../../services/config/parseServiceEnvBool.js'

/**
 * External TRM API Configuration
 */
export interface ExternalTrmApiConfig {
  /** Enable external TRM API integration */
  enabled: boolean
  /** API endpoint URL */
  url?: string
  /** API key for authentication */
  apiKey?: string
  /** Request timeout in milliseconds */
  timeout?: number
  /** Maximum retry attempts */
  maxRetries?: number
  /** Retry delay in milliseconds */
  retryDelay?: number
}

/**
 * Chain-specific Risk Database Configuration
 */
export interface ChainRiskDatabaseConfig {
  /** Enable chain-specific risk database */
  enabled: boolean
  /** Database file path or URL */
  source?: string
  /** Update interval in milliseconds */
  updateInterval?: number
  /** Supported chains */
  supportedChains?: string[]
}

/**
 * On-chain Analysis Configuration
 */
export interface OnChainAnalysisConfig {
  /** Enable on-chain analysis */
  enabled: boolean
  /** RPC provider URLs by chain */
  rpcUrls?: Record<string, string>
  /** Analysis depth (number of blocks to analyze) */
  analysisDepth?: number
  /** Minimum transaction count threshold for analysis */
  minTransactionCount?: number
  /** Suspicious pattern detection enabled */
  patternDetection?: boolean
}

/**
 * TRM Service Configuration
 */
export interface TrmServiceConfig {
  /** External TRM API configuration */
  externalApi: ExternalTrmApiConfig
  /** Chain-specific risk database configuration */
  chainRiskDatabase: ChainRiskDatabaseConfig
  /** On-chain analysis configuration */
  onChainAnalysis: OnChainAnalysisConfig
  /** Enable caching */
  enableCache: boolean
  /** Cache TTL in seconds */
  cacheTTL: number
}

/**
 * Load TRM configuration from environment variables
 */
export function loadTrmConfig(): TrmServiceConfig {
  return {
    externalApi: {
      enabled: parseServiceEnvBool('TRM_EXTERNAL_API_ENABLED', false),
      // Note: TRM Labs API endpoint may vary. Common endpoints:
      // - https://api.trmlabs.com/v1/screen (may not exist)
      // - https://api.trmlabs.com/v1/addresses/screen
      // - https://api.trmlabs.com/v1/addresses/{address}
      // Update this based on actual TRM Labs API documentation
      url: process.env.TRM_EXTERNAL_API_URL || 'https://api.trmlabs.com/v1/addresses/screen',
      apiKey: process.env.TRM_EXTERNAL_API_KEY,
      timeout: parseInt(process.env.TRM_EXTERNAL_API_TIMEOUT || '5000', 10),
      maxRetries: parseInt(process.env.TRM_EXTERNAL_API_MAX_RETRIES || '3', 10),
      retryDelay: parseInt(process.env.TRM_EXTERNAL_API_RETRY_DELAY || '1000', 10),
    },
    chainRiskDatabase: {
      enabled: process.env.TRM_CHAIN_RISK_DB_ENABLED === 'true',
      source: process.env.TRM_CHAIN_RISK_DB_SOURCE || './data/chain-risk-database.json',
      updateInterval: parseInt(process.env.TRM_CHAIN_RISK_DB_UPDATE_INTERVAL || '3600000', 10), // 1 hour
      supportedChains: process.env.TRM_CHAIN_RISK_DB_CHAINS?.split(',') || [
        'ETHEREUM',
        'POLYGON',
        'ARBITRUM',
        'OPTIMISM',
        'BASE',
        'BNB',
        'AVALANCHE',
      ],
    },
    onChainAnalysis: {
      enabled: parseServiceEnvBool('TRM_ONCHAIN_ANALYSIS_ENABLED', false),
      rpcUrls: {
        ETHEREUM: getEnvOverrideRpcUrl(ChainId._1) || '',
        POLYGON: process.env.RPC_URL_137 || '',
        ARBITRUM: process.env.RPC_URL_42161 || '',
        OPTIMISM: process.env.RPC_URL_10 || '',
        BASE: process.env.RPC_URL_8453 || '',
        BNB: process.env.RPC_URL_56 || '',
        AVALANCHE: process.env.RPC_URL_43114 || '',
      },
      analysisDepth: parseInt(process.env.TRM_ONCHAIN_ANALYSIS_DEPTH || '1000', 10),
      minTransactionCount: parseInt(process.env.TRM_ONCHAIN_ANALYSIS_MIN_TX || '10', 10),
      patternDetection: parseServiceEnvBool('TRM_ONCHAIN_ANALYSIS_PATTERNS', false),
    },
    enableCache: parseServiceEnvBool('TRM_CACHE_ENABLED', true),
    cacheTTL: parseInt(process.env.TRM_CACHE_TTL || '3600', 10),
  }
}

/**
 * Default TRM configuration
 */
export const DEFAULT_TRM_CONFIG: TrmServiceConfig = loadTrmConfig()

