/**
 * Fee Data Resolver
 *
 * Resolves FeeData type as defined in schema.ts:
 *   type FeeData {
 *     sellFeeBps: String
 *     buyFeeBps: String
 *     feeTakenOnTransfer: Boolean
 *     externalTransferFailed: Boolean
 *     sellReverted: Boolean
 *   }
 *
 * Relationship with Token.feeData:
 * - The FeeData **object** is produced by Token.feeData (Token_implements_IContract_Resolver.ts).
 * - FeeDataResolver only resolves **fields** (sellFeeBps, buyFeeBps, etc.) of that object.
 * - Parent is the FeeData object returned by Token.feeData. When parent is null/undefined or
 *   fields are missing, these resolvers return undefined ("找不到数据").
 *
 * When FeeData / fields appear "no data":
 * 1. Token.feeData returned undefined → no FeeData object → client gets null for feeData.
 * 2. Token.feeData gets data from: parent → context.tokenIndex (localToken.feeData) → cache → getTokenFeeData.
 * 3. getTokenFeeData returns null when: no entry in local data (unifiedDataSource / localFeeData.json)
 *    and external API disabled or returns nothing.
 * 4. From-context result is now cached so subsequent requests can hit cache.
 *
 * Provides field-level validation and transformation:
 * - Validates feeBps values are valid numeric strings (0-10000 range for basis points)
 * - Formats feeBps values for display
 * - Validates boolean fields
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import type { Maybe } from '../../types/graphql.js'
import { getLogger } from '../../utils/logger.js'
import { safeParseFloat } from '../utils/cleanup.js'
import type { GraphQLContext } from '../server.js'
import { createTokenResolverErrorContext } from './Token_implements_IContract_Resolver.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'

/**
 * Validate and normalize feeBps (basis points) value
 * FeeBps should be a string representing a number between 0 and 10000 (0% to 100%)
 *
 * @param value - The feeBps value to validate (string, number, null, or undefined)
 * @param graphQLContext - The GraphQL context
 * @param fieldName - The field name for error context
 * @returns Validated feeBps as string, or undefined if invalid
 */
function validateFeeBps(value: string | number | null | undefined, graphQLContext: GraphQLContext, fieldName: string): Maybe<string> {
  const timestamp = Number(generateTimestamp('unix'))
  const randomString = Math.random().toString(36).substring(2, 9)
  const errorContext = createTokenResolverErrorContext('FeeData.validateFeeBps', {
    value,
    requestId: graphQLContext.requestId,
    timestamp,
    randomString,
  }, graphQLContext)
  if (value === null || value === undefined) {
    getLogger().debug(`FeeData.${fieldName}: Missing value`, { ...errorContext, timestamp, randomString })
    return undefined
  }

  // Convert to string if number
  const stringValue = typeof value === 'number' ? String(value) : String(value).trim()

  // Empty string is invalid
  if (stringValue === '') {
    getLogger().debug(`FeeData.${fieldName}: Empty string`, { ...errorContext, timestamp, randomString })
    return undefined
  }

  // Parse as float
  const numValue = safeParseFloat(stringValue)

  // Check if parsing failed (NaN or Infinity)
  if (numValue === null) {
    getLogger().warn(`FeeData.${fieldName}: Invalid feeBps value (NaN/Infinity)`, { ...errorContext, timestamp, randomString })
    return undefined
  }

  // Validate range: basis points should be between 0 and 10000 (0% to 100%)
  if (numValue < 0 || numValue > 10000) {
    getLogger().warn(`FeeData.${fieldName}: FeeBps value out of valid range (0-10000)`, { ...errorContext, timestamp, randomString })
    return undefined
  }

  // Return as string, removing unnecessary decimal places if it's a whole number
  // Format: "100" instead of "100.0", but keep decimals if needed: "12.5"
  if (Number.isInteger(numValue)) {
    return String(Math.floor(numValue))
  }

  // For decimal values, limit to 2 decimal places for display
  return numValue.toFixed(2).replace(/\.?0+$/, '')
}


/**
 * Format feeBps for display
 * Converts basis points to percentage string (e.g., "100" -> "1.00%")
 *
 * @param feeBps - The feeBps value as string
 * @param graphQLContext - The GraphQL context
 * @param fieldName - The field name for error context
 * @returns Formatted percentage string or undefined
 */
export function formatFeeBpsForDisplay(feeBps: Maybe<string>, graphQLContext: GraphQLContext, fieldName: string): Maybe<string> {
  const timestamp = Number(generateTimestamp('unix'))
  const randomString = Math.random().toString(36).substring(2, 9)
  const errorContext = createTokenResolverErrorContext('FeeData.formatFeeBpsForDisplay', {
    feeBps,
    requestId: graphQLContext.requestId,
    timestamp,
    randomString,
  }, graphQLContext)
  if (!feeBps) {
    getLogger().debug(`FeeData.${fieldName}: Missing feeBps`, { ...errorContext, timestamp, randomString })
    return undefined
  }

  const numValue = safeParseFloat(feeBps)
  if (numValue === null) {
    getLogger().debug(`FeeData.${fieldName}: Invalid feeBps value for formatting`, { ...errorContext, timestamp, randomString })
    return undefined
  }

  // Validate range: basis points should be between 0 and 10000 (0% to 100%)
  if (numValue < 0 || numValue > 10000) {
    getLogger().debug(`FeeData.${fieldName}: FeeBps value out of valid range (0-10000)`, { ...errorContext, timestamp, randomString })
    return undefined
  }

  // Convert basis points to percentage (divide by 100)
  const percentage = numValue / 100

  // Format with 2 decimal places, remove trailing zeros
  const formatted = percentage.toFixed(2).replace(/\.?0+$/, '')
  return `${formatted}%`
}

/**
 * Validate and normalize boolean value
 * Handles various input types: boolean, string, number, null, undefined
 *
 * @param value - The boolean value to validate
 * @param fieldName - The field name for error context
 * @param timestamp - The timestamp for error context
 * @param randomString - The random string for error context
 * @param graphQLContext - The GraphQL context
 * @returns Validated boolean or undefined if invalid/missing
 */
function validateBoolean(
  value: unknown,
  fieldName: string,
  graphQLContext: GraphQLContext,
): Maybe<boolean> {
  const timestamp = Number(generateTimestamp('unix'))
  const randomString = Math.random().toString(36).substring(2, 9)
  const errorContext = createTokenResolverErrorContext('FeeData.validateBoolean', {
    value,
    requestId: graphQLContext.requestId,
    timestamp,
    randomString,
  }, graphQLContext)
  // Explicitly check for null/undefined (not using !value to avoid treating false as missing)
  if (value === null || value === undefined) {
    getLogger().debug(`FeeData.${fieldName}: Missing boolean value`, { ...errorContext, timestamp: generateTimestamp('unix'), randomString: Math.random().toString(36).substring(2, 9) })
    return undefined
  }

  // Handle boolean type directly
  if (typeof value === 'boolean') {
    return value
  }

  // Handle string representations of boolean
  if (typeof value === 'string') {
    const lowerValue = value.toLowerCase().trim()
    if (lowerValue === 'true' || lowerValue === '1' || lowerValue === 'yes') {
      return true
    }
    if (lowerValue === 'false' || lowerValue === '0' || lowerValue === 'no') {
      return false
    }
    // Invalid string value
    getLogger().debug(`FeeData.${fieldName}: Invalid boolean string value`, { ...errorContext, timestamp, randomString })
    return undefined
  }

  // Handle number (0 = false, non-zero = true)
  if (typeof value === 'number') {
    return value !== 0
  }

  // Invalid type
  getLogger().debug(`FeeData.${fieldName}: Invalid boolean value type`, { ...errorContext, timestamp, randomString })
  return undefined
}

/**
 * Create a boolean field resolver (closed over graphQLContext).
 * Reduces code duplication for feeTakenOnTransfer, externalTransferFailed, sellReverted.
 * Call from the resolver object with graphQLContext so the factory receives context at runtime.
 */
function createBooleanFieldResolver(
  fieldName: keyof ResolversParentTypes['FeeData'],
  graphQLContext: GraphQLContext
) {
  return (
    parent: Maybe<ResolversParentTypes['FeeData']>,
    _args: unknown,
    _context: GraphQLContext
  ): Maybe<boolean> => {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    const errorContext = createTokenResolverErrorContext(`FeeData.${fieldName}`, {
      sellFeeBps: parent?.sellFeeBps,
      buyFeeBps: parent?.buyFeeBps,
      feeTakenOnTransfer: parent?.feeTakenOnTransfer,
      externalTransferFailed: parent?.externalTransferFailed,
      sellReverted: parent?.sellReverted,
      requestId: graphQLContext.requestId,
      timestamp,
      randomString,
    }, graphQLContext)

    if (!parent) {
      getLogger().debug(`FeeData.${fieldName}: Missing parent`, { ...errorContext, timestamp, randomString })
      return undefined
    }

    const value = parent[fieldName] as unknown
    return validateBoolean(value, fieldName, graphQLContext)
  }
}

export const FeeDataResolvers = {
  FeeData: {
    /**
     * Resolve FeeData.sellFeeBps field
     * Validates and normalizes sell fee in basis points
     * Schema: sellFeeBps: String (optional)
     *
     * Validation:
     * - Must be a valid numeric string
     * - Must be between 0 and 10000 (0% to 100%)
     * - Returns undefined if invalid
     *
     * Note: Returns basis points as string (e.g., "100" for 1%).
     * Use formatFeeBpsForDisplay() to convert to percentage format (e.g., "1.00%").
     */
    sellFeeBps: (parent: Maybe<ResolversParentTypes['FeeData']>, graphQLContext: GraphQLContext): Maybe<string> => {
      const fieldName = 'sellFeeBps'
      const timestamp = Number(generateTimestamp('unix'))
      const randomString = Math.random().toString(36).substring(2, 9)
      const errorContext = createTokenResolverErrorContext(`FeeData.${fieldName}`, {
        sellFeeBps: parent?.sellFeeBps,
        buyFeeBps: parent?.buyFeeBps,
        feeTakenOnTransfer: parent?.feeTakenOnTransfer,
        externalTransferFailed: parent?.externalTransferFailed,
        sellReverted: parent?.sellReverted,
        requestId: graphQLContext.requestId,
        timestamp,
        randomString,
      }, graphQLContext)
      if (!parent) {
        getLogger().debug(`FeeData.${fieldName}: Missing parent`, { ...errorContext, timestamp, randomString })
        return undefined
      }
      const value = parent.sellFeeBps as Maybe<string>
      if (!value) {
        getLogger().debug(`FeeData.${fieldName}: Missing sellFeeBps`, { ...errorContext, timestamp, randomString })
        return undefined
      }
      const validated = validateFeeBps(value, graphQLContext, fieldName)

      // Log formatted value for debugging (using formatFeeBpsForDisplay for better readability)
      if (validated) {
        const formatted = formatFeeBpsForDisplay(validated, graphQLContext, fieldName)
        getLogger().debug(`FeeData.${fieldName}: Validated and formatted`, { ...errorContext, timestamp, randomString, basisPoints: validated, percentage: formatted })
      }

      // 0 bps = 无有效买卖税，与公网「无费字段」语义一致，避免客户端把 "0" 当成显式费率。
      const bpsNum = validated != null ? safeParseFloat(validated) : null
      if (bpsNum !== null && bpsNum === 0) {
        return undefined
      }

      return validated
    },

    /**
     * Resolve FeeData.buyFeeBps field
     * Validates and normalizes buy fee in basis points
     * Schema: buyFeeBps: String (optional)
     *
     * Validation:
     * - Must be a valid numeric string
     * - Must be between 0 and 10000 (0% to 100%)
     * - Returns undefined if invalid
     *
     * Note: Returns basis points as string (e.g., "100" for 1%).
     * Use formatFeeBpsForDisplay() to convert to percentage format (e.g., "1.00%").
     */
    buyFeeBps: (parent: Maybe<ResolversParentTypes['FeeData']>, graphQLContext: GraphQLContext): Maybe<string> => {
      const fieldName = 'buyFeeBps'
      const timestamp = Number(generateTimestamp('unix'))
      const randomString = Math.random().toString(36).substring(2, 9)
      const errorContext = createTokenResolverErrorContext(`FeeData.${fieldName}`, {
        buyFeeBps: parent?.buyFeeBps,
        sellFeeBps: parent?.sellFeeBps,
        feeTakenOnTransfer: parent?.feeTakenOnTransfer,
        externalTransferFailed: parent?.externalTransferFailed,
        sellReverted: parent?.sellReverted,
        requestId: graphQLContext.requestId,
        timestamp,
        randomString,
      }, graphQLContext)
      if (!parent) {
        getLogger().debug(`FeeData.${fieldName}: Missing parent`, { ...errorContext, timestamp, randomString })
        return undefined
      }
      const value = parent.buyFeeBps as Maybe<string>
      if (!value) {
        getLogger().debug(`FeeData.${fieldName}: Missing buyFeeBps`, { ...errorContext, timestamp, randomString })
        return undefined
      }
      const validated = validateFeeBps(value, graphQLContext, fieldName)

      // Log formatted value for debugging (using formatFeeBpsForDisplay for better readability)
      if (validated) {
        const formatted = formatFeeBpsForDisplay(validated, graphQLContext, fieldName)
        getLogger().debug(`FeeData.${fieldName}: Validated and formatted`, { ...errorContext, timestamp, randomString, basisPoints: validated, percentage: formatted })
      }

      const bpsNum = validated != null ? safeParseFloat(validated) : null
      if (bpsNum !== null && bpsNum === 0) {
        return undefined
      }

      return validated
    },

    /**
     * Resolve FeeData.feeTakenOnTransfer field
     * Validates boolean value. graphQLContext is passed at resolver invocation time by Apollo.
     * Schema: feeTakenOnTransfer: Boolean (optional)
     */
    feeTakenOnTransfer: (
      parent: Maybe<ResolversParentTypes['FeeData']>,
      _args: unknown,
      graphQLContext: GraphQLContext
    ) => createBooleanFieldResolver('feeTakenOnTransfer', graphQLContext)(parent, _args, graphQLContext),

    /**
     * Resolve FeeData.externalTransferFailed field
     * Validates boolean value. graphQLContext is passed at resolver invocation time by Apollo.
     * Schema: externalTransferFailed: Boolean (optional)
     */
    externalTransferFailed: (
      parent: Maybe<ResolversParentTypes['FeeData']>,
      _args: unknown,
      graphQLContext: GraphQLContext
    ) => createBooleanFieldResolver('externalTransferFailed', graphQLContext)(parent, _args, graphQLContext),

    /**
     * Resolve FeeData.sellReverted field
     * Validates boolean value. graphQLContext is passed at resolver invocation time by Apollo.
     * Schema: sellReverted: Boolean (optional)
     */
    sellReverted: (
      parent: Maybe<ResolversParentTypes['FeeData']>,
      _args: unknown,
      graphQLContext: GraphQLContext
    ) => createBooleanFieldResolver('sellReverted', graphQLContext)(parent, _args, graphQLContext),
  },
}

