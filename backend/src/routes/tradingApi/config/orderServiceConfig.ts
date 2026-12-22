import { parseServiceEnvBool } from '../../../services/config/parseServiceEnvBool.js'

/**
 * Order Service Configuration
 *
 * Configuration for order service including order validation,
 * signature verification, and storage settings.
 */

/**
 * Order Service Configuration
 */
export interface OrderServiceConfig {
  /** Enable order signature validation */
  enableSignatureValidation: boolean
  /** Order expiration buffer in seconds */
  expirationBufferSecs: number
  /** Maximum order age in seconds */
  maxOrderAgeSecs: number
  /** Enable order storage */
  enableOrderStorage: boolean
  /** Order storage TTL in milliseconds */
  orderStorageTTL: number
}

/**
 * Default Order Service Configuration
 */
export const DEFAULT_ORDER_SERVICE_CONFIG: OrderServiceConfig = {
  enableSignatureValidation: process.env.ORDER_ENABLE_SIGNATURE_VALIDATION !== 'true',
  expirationBufferSecs: parseInt(process.env.ORDER_EXPIRATION_BUFFER_SECS || '300', 10),
  maxOrderAgeSecs: parseInt(process.env.ORDER_MAX_AGE_SECS || '604800', 10), // 7 days
  enableOrderStorage: process.env.ORDER_ENABLE_STORAGE !== 'true',
  orderStorageTTL: parseInt(process.env.ORDER_STORAGE_TTL || '604800000', 10), // 7 days in ms
}

/**
 * Load Order Service Configuration
 */
export function loadOrderServiceConfig(): OrderServiceConfig {
  return {
    ...DEFAULT_ORDER_SERVICE_CONFIG,
    enableSignatureValidation: parseServiceEnvBool(
      'ORDER_ENABLE_SIGNATURE_VALIDATION',
      DEFAULT_ORDER_SERVICE_CONFIG.enableSignatureValidation
    ),
    expirationBufferSecs: parseInt(
      process.env.ORDER_EXPIRATION_BUFFER_SECS || String(DEFAULT_ORDER_SERVICE_CONFIG.expirationBufferSecs),
      10
    ),
    maxOrderAgeSecs: parseInt(
      process.env.ORDER_MAX_AGE_SECS || String(DEFAULT_ORDER_SERVICE_CONFIG.maxOrderAgeSecs),
      10
    ),
    enableOrderStorage: parseServiceEnvBool(
      'ORDER_ENABLE_STORAGE',
      DEFAULT_ORDER_SERVICE_CONFIG.enableOrderStorage
    ),
    orderStorageTTL: parseInt(
      process.env.ORDER_STORAGE_TTL || String(DEFAULT_ORDER_SERVICE_CONFIG.orderStorageTTL),
      10
    ),
  }
}

