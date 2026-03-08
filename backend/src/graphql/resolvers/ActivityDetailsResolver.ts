/**
 * Activity Details Resolver
 *
 * Resolver for ActivityDetails union type
 * Determines the concrete type based on object properties
 *
 * ActivityDetails is a union type that can be one of:
 * - TransactionDetails: Standard blockchain transaction with status, hash, nonce, etc.
 * - SwapOrderDetails: UniswapX swap order with swapOrderStatus, swapOrderType, encodedOrder
 * - OnRampTransactionDetails: Fiat-to-crypto on-ramp transaction with onRampTransfer
 * - OffRampTransactionDetails: Crypto-to-fiat off-ramp transaction with offRampTransfer
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'

/**
 * Type definitions for ActivityDetails resolver
 * Based on the ActivityDetails union type
 */
export interface ActivityDetailsParent {
  onRampTransfer?:ResolversParentTypes['OnRampTransfer']
  offRampTransfer?:ResolversParentTypes['OffRampTransfer']
  swapOrderStatus?: string
  swapOrderType?: string
  encodedOrder?: string
  transactionStatus?: string
  nonce?: number
  hash?: string
  from?: string
  to?: string
  [key: string]: unknown
}

/**
 * Check if an object has a property with a non-empty string value
 *
 * @param obj - Object to check
 * @param prop - Property name
 * @returns True if property exists and is a non-empty string
 */
function hasStringProperty(obj: unknown, prop: string): boolean {
  return (
    obj !== null &&
    typeof obj === 'object' &&
    prop in obj &&
    typeof (obj as Record<string, unknown>)[prop] === 'string' &&
    (obj as Record<string, unknown>)[prop] !== ''
  )
}

/**
 * Check if an object has a property with a non-null object value
 *
 * @param obj - Object to check
 * @param prop - Property name
 * @returns True if property exists and is a non-null object
 */
function hasObjectProperty(obj: unknown, prop: string): boolean {
  return (
    obj !== null &&
    typeof obj === 'object' &&
    prop in obj &&
    typeof (obj as Record<string, unknown>)[prop] === 'object' &&
    (obj as Record<string, unknown>)[prop] !== null
  )
}

/**
 * Check if an object has a property with a number value
 *
 * @param obj - Object to check
 * @param prop - Property name
 * @returns True if property exists and is a number
 */
function hasNumberProperty(obj: unknown, prop: string): boolean {
  return (
    obj !== null &&
    typeof obj === 'object' &&
    prop in obj &&
    typeof (obj as Record<string, unknown>)[prop] === 'number' &&
    !isNaN((obj as Record<string, unknown>)[prop] as number)
  )
}

/**
 * Resolve ActivityDetails union type
 * Determines the concrete type based on object properties
 *
 * Priority order:
 * 1. Ramp transaction types (OnRampTransactionDetails, OffRampTransactionDetails)
 * 2. Swap order type (SwapOrderDetails)
 * 3. Standard transaction (TransactionDetails) - default fallback
 *
 * @param obj - ActivityDetails parent object
 * @returns Concrete type name or null if cannot determine
 */
function resolveActivityDetailsType(
  obj: ActivityDetailsParent | undefined | null
): 'TransactionDetails' | 'SwapOrderDetails' | 'OnRampTransactionDetails' | 'OffRampTransactionDetails' | null {
  if (!obj || typeof obj !== 'object') {
    return null
  }

  // ===== Ramp transaction types (check first, most specific) =====
  // OnRampTransactionDetails: has onRampTransfer (required field)
  if (hasObjectProperty(obj, 'onRampTransfer')) {
    return 'OnRampTransactionDetails'
  }

  // OffRampTransactionDetails: has offRampTransfer (required field)
  if (hasObjectProperty(obj, 'offRampTransfer')) {
    return 'OffRampTransactionDetails'
  }

  // ===== Swap order type =====
  // SwapOrderDetails: has swapOrderStatus, swapOrderType, and encodedOrder
  // All three fields are required in schema, but we check for at least one to be flexible
  // Also check for other SwapOrderDetails-specific fields like offerer, hash, expiry
  // Note: SwapOrderDetails has both 'hash' and 'offerer', which distinguishes it from TransactionDetails
  if (
    hasStringProperty(obj, 'swapOrderStatus') ||
    hasStringProperty(obj, 'swapOrderType') ||
    hasStringProperty(obj, 'encodedOrder') ||
    // Check for SwapOrderDetails-specific combination: offerer + hash + expiry
    (hasStringProperty(obj, 'offerer') && hasStringProperty(obj, 'hash') && hasNumberProperty(obj, 'expiry'))
  ) {
    return 'SwapOrderDetails'
  }

  // ===== Standard transaction type (default fallback) =====
  // TransactionDetails: has transactionStatus, nonce, hash, from, to
  // These fields are required in schema, but we check for at least one to be flexible
  // Note: TransactionDetails has 'hash' but not 'offerer', which distinguishes it from SwapOrderDetails
  // Also, TransactionDetails has 'transactionStatus' which SwapOrderDetails doesn't have
  if (
    hasStringProperty(obj, 'transactionStatus') ||
    (hasNumberProperty(obj, 'nonce') && !hasStringProperty(obj, 'offerer')) || // nonce without offerer indicates TransactionDetails
    (hasStringProperty(obj, 'hash') && !hasStringProperty(obj, 'offerer')) || // hash without offerer indicates TransactionDetails
    hasStringProperty(obj, 'from') ||
    hasStringProperty(obj, 'to')
  ) {
    return 'TransactionDetails'
  }

  // Default fallback: if no specific indicators found, assume TransactionDetails
  // This is the most common type and serves as the default
  return 'TransactionDetails'
}

export const ActivityDetailsResolvers = {
  ActivityDetails: {
    __resolveType: (obj: ResolversParentTypes['ActivityDetails']) =>
      resolveActivityDetailsType(obj as ActivityDetailsParent),
  },
}

