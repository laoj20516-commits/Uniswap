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
  enableSignatureValidation: process.env.ORDER_ENABLE_SIGNATURE_VALIDATION !== 'false',
  expirationBufferSecs: parseInt(process.env.ORDER_EXPIRATION_BUFFER_SECS || '300', 10),
  maxOrderAgeSecs: parseInt(process.env.ORDER_MAX_AGE_SECS || '604800', 10), // 7 days
  enableOrderStorage: process.env.ORDER_ENABLE_STORAGE !== 'false',
  orderStorageTTL: parseInt(process.env.ORDER_STORAGE_TTL || '604800000', 10), // 7 days in ms
}

/**
 * Load Order Service Configuration
 */
export function loadOrderServiceConfig(): OrderServiceConfig {
  return {
    ...DEFAULT_ORDER_SERVICE_CONFIG,
    enableSignatureValidation: process.env.ORDER_ENABLE_SIGNATURE_VALIDATION !== 'false',
    expirationBufferSecs: parseInt(process.env.ORDER_EXPIRATION_BUFFER_SECS || '300', 10),
    maxOrderAgeSecs: parseInt(process.env.ORDER_MAX_AGE_SECS || '604800', 10),
    enableOrderStorage: process.env.ORDER_ENABLE_STORAGE !== 'false',
    orderStorageTTL: parseInt(process.env.ORDER_STORAGE_TTL || '604800000', 10),
  }
}

