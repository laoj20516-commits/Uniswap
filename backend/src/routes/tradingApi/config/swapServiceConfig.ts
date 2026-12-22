import { parseServiceEnvBool } from '../../../services/config/parseServiceEnvBool.js'

/**
 * Swap Service Configuration
 *
 * Configuration for swap service including gas estimation,
 * transaction simulation, and timeout settings.
 */

/**
 * Swap Service Configuration
 */
export interface SwapServiceConfig {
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
  /** Enable permit signature validation */
  enablePermitValidation: boolean
}

/**
 * Default Swap Service Configuration
 */
export const DEFAULT_SWAP_SERVICE_CONFIG: SwapServiceConfig = {
  enableSimulation: true,
  enableGasPriceRefresh: true,
  gasPriceMultiplier: 1.2,
  transactionTimeout: 30000,
  maxGasLimit: '500000',
  enablePermitValidation: true,
}

/**
 * Load Swap Service Configuration
 */
export function loadSwapServiceConfig(): SwapServiceConfig {
  return {
    ...DEFAULT_SWAP_SERVICE_CONFIG,
    enableSimulation: parseServiceEnvBool(
      'SWAP_ENABLE_SIMULATION',
      DEFAULT_SWAP_SERVICE_CONFIG.enableSimulation
    ),
    enableGasPriceRefresh: parseServiceEnvBool(
      'SWAP_ENABLE_GAS_PRICE_REFRESH',
      DEFAULT_SWAP_SERVICE_CONFIG.enableGasPriceRefresh
    ),
    gasPriceMultiplier: parseFloat(
      process.env.SWAP_GAS_PRICE_MULTIPLIER || String(DEFAULT_SWAP_SERVICE_CONFIG.gasPriceMultiplier)
    ),
    transactionTimeout: parseInt(
      process.env.SWAP_TRANSACTION_TIMEOUT || String(DEFAULT_SWAP_SERVICE_CONFIG.transactionTimeout),
      10
    ),
    maxGasLimit: process.env.SWAP_MAX_GAS_LIMIT || DEFAULT_SWAP_SERVICE_CONFIG.maxGasLimit,
    enablePermitValidation: parseServiceEnvBool(
      'SWAP_ENABLE_PERMIT_VALIDATION',
      DEFAULT_SWAP_SERVICE_CONFIG.enablePermitValidation
    ),
  }
}

