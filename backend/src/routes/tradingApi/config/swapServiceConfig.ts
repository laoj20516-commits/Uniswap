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
  enableSimulation: process.env.SWAP_ENABLE_SIMULATION !== 'false',
  enableGasPriceRefresh: process.env.SWAP_ENABLE_GAS_PRICE_REFRESH !== 'false',
  gasPriceMultiplier: parseFloat(process.env.SWAP_GAS_PRICE_MULTIPLIER || '1.2'),
  transactionTimeout: parseInt(process.env.SWAP_TRANSACTION_TIMEOUT || '30000', 10),
  maxGasLimit: process.env.SWAP_MAX_GAS_LIMIT || '500000',
  enablePermitValidation: process.env.SWAP_ENABLE_PERMIT_VALIDATION !== 'false',
}

/**
 * Load Swap Service Configuration
 */
export function loadSwapServiceConfig(): SwapServiceConfig {
  return {
    ...DEFAULT_SWAP_SERVICE_CONFIG,
    enableSimulation: process.env.SWAP_ENABLE_SIMULATION !== 'false',
    enableGasPriceRefresh: process.env.SWAP_ENABLE_GAS_PRICE_REFRESH !== 'false',
    gasPriceMultiplier: parseFloat(process.env.SWAP_GAS_PRICE_MULTIPLIER || '1.2'),
    transactionTimeout: parseInt(process.env.SWAP_TRANSACTION_TIMEOUT || '30000', 10),
    maxGasLimit: process.env.SWAP_MAX_GAS_LIMIT || '500000',
    enablePermitValidation: process.env.SWAP_ENABLE_PERMIT_VALIDATION !== 'false',
  }
}

