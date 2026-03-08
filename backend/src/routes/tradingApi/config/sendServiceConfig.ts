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
  enableSimulation: process.env.SEND_ENABLE_SIMULATION !== 'false',
  enableGasPriceRefresh: process.env.SEND_ENABLE_GAS_PRICE_REFRESH !== 'false',
  gasPriceMultiplier: parseFloat(process.env.SEND_GAS_PRICE_MULTIPLIER || '1.2'),
  transactionTimeout: parseInt(process.env.SEND_TRANSACTION_TIMEOUT || '30000', 10),
  maxGasLimit: process.env.SEND_MAX_GAS_LIMIT || '100000',
  enableGasFeeUSD: process.env.SEND_ENABLE_GAS_FEE_USD !== 'false',
  gasFeeUSDTimeout: parseInt(process.env.SEND_GAS_FEE_USD_TIMEOUT || '5000', 10),
}

/**
 * Load Send Service Configuration
 */
export function loadSendServiceConfig(): SendServiceConfig {
  return {
    ...DEFAULT_SEND_SERVICE_CONFIG,
    enableSimulation: process.env.SEND_ENABLE_SIMULATION !== 'false',
    enableGasPriceRefresh: process.env.SEND_ENABLE_GAS_PRICE_REFRESH !== 'false',
    gasPriceMultiplier: parseFloat(process.env.SEND_GAS_PRICE_MULTIPLIER || '1.2'),
    transactionTimeout: parseInt(process.env.SEND_TRANSACTION_TIMEOUT || '30000', 10),
    maxGasLimit: process.env.SEND_MAX_GAS_LIMIT || '100000',
    enableGasFeeUSD: process.env.SEND_ENABLE_GAS_FEE_USD !== 'false',
    gasFeeUSDTimeout: parseInt(process.env.SEND_GAS_FEE_USD_TIMEOUT || '5000', 10),
  }
}

