import { parseServiceEnvBool } from '../../../services/config/parseServiceEnvBool.js'

/**
 * Send Service Configuration
 *
 * Configuration for send service including gas estimation,
 * transaction simulation, and timeout settings.
 */

/**
 * Send Service Configuration
 */
export interface SendServiceConfig {
  /** Enable transaction simulation */
  enableSimulation: boolean
  /** Enable gas price refresh */
  enableGasPriceRefresh: boolean
  /** Default gas price multiplier for safety */
  gasPriceMultiplier: number
  /** Transaction timeout in milliseconds */
  transactionTimeout: number
  /** Maximum gas limit */
  maxGasLimit: string
  /** Enable gas fee USD calculation */
  enableGasFeeUSD: boolean
  /** Gas fee USD calculation timeout in milliseconds */
  gasFeeUSDTimeout: number
}

/**
 * Default Send Service Configuration
 */
export const DEFAULT_SEND_SERVICE_CONFIG: SendServiceConfig = {
  enableSimulation: true,
  enableGasPriceRefresh: true,
  gasPriceMultiplier: 1.2,
  transactionTimeout: 30000,
  maxGasLimit: '100000',
  enableGasFeeUSD: true,
  gasFeeUSDTimeout: 5000,
}

/**
 * Load Send Service Configuration
 */
export function loadSendServiceConfig(): SendServiceConfig {
  return {
    ...DEFAULT_SEND_SERVICE_CONFIG,
    enableSimulation: parseServiceEnvBool(
      'SEND_ENABLE_SIMULATION',
      DEFAULT_SEND_SERVICE_CONFIG.enableSimulation
    ),
    enableGasPriceRefresh: parseServiceEnvBool(
      'SEND_ENABLE_GAS_PRICE_REFRESH',
      DEFAULT_SEND_SERVICE_CONFIG.enableGasPriceRefresh
    ),
    gasPriceMultiplier: parseFloat(
      process.env.SEND_GAS_PRICE_MULTIPLIER || String(DEFAULT_SEND_SERVICE_CONFIG.gasPriceMultiplier)
    ),
    transactionTimeout: parseInt(
      process.env.SEND_TRANSACTION_TIMEOUT || String(DEFAULT_SEND_SERVICE_CONFIG.transactionTimeout),
      10
    ),
    maxGasLimit: process.env.SEND_MAX_GAS_LIMIT || DEFAULT_SEND_SERVICE_CONFIG.maxGasLimit,
    enableGasFeeUSD: parseServiceEnvBool(
      'SEND_ENABLE_GAS_FEE_USD',
      DEFAULT_SEND_SERVICE_CONFIG.enableGasFeeUSD
    ),
    gasFeeUSDTimeout: parseInt(
      process.env.SEND_GAS_FEE_USD_TIMEOUT || String(DEFAULT_SEND_SERVICE_CONFIG.gasFeeUSDTimeout),
      10
    ),
  }
}

