/**
 * Asset Activity Resolvers
 *
 * Resolvers for asset activity related types including AssetChange union type and AssetActivity
 *
 * AssetChange is a union type that can be one of:
 * - TokenTransfer: Token transfer between addresses
 * - NftTransfer: NFT transfer between addresses
 * - OnRampTransfer: On-ramp transaction (fiat to crypto)
 * - TokenApproval: Token approval for spending
 * - NftApproval: NFT approval for specific token
 * - NftApproveForAll: NFT approval for all tokens
 * - OffRampTransfer: Off-ramp transaction (crypto to fiat)
 *
 * AssetActivity: Asset activity record with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import type { OffRampServiceProvider } from '../../types/graphql.js'
import { Chain as ChainEnum, GraphQLTypename, TransactionStatus as TransactionStatusEnum } from '../../types/graphql.js'
import { generateTimestamp, getCurrentTimestamp, getCurrentUnixTimestamp } from '../../services/time-helpers/index.js'
import { getLogger } from '../../utils/logger.js'

/** Valid GraphQL `Chain` enum runtime values (string enum). */
const VALID_CHAIN_VALUES = new Set<string>(
  Object.values(ChainEnum).filter((v) => typeof v === 'string'),
)

function isChainEnumString(v: unknown): boolean {
  return typeof v === 'string' && VALID_CHAIN_VALUES.has(v)
}

/**
 * Recover `chain` when parent lost it (e.g. cache / partial DTO) from `ActivityDetails` shapes.
 */
function chainFromActivityDetails(details: unknown): ChainEnum | null {
  if (!details || typeof details !== 'object') {
    return null
  }
  const d = details as Record<string, unknown>

  const application = d.application
  if (application && typeof application === 'object' && application !== null) {
    const c = (application as { chain?: unknown }).chain
    if (isChainEnumString(c)) {
      return c as ChainEnum
    }
  }

  const assetChanges = d.assetChanges
  if (Array.isArray(assetChanges)) {
    for (const change of assetChanges) {
      if (!change || typeof change !== 'object') {
        continue
      }
      const token = (change as { token?: { chain?: unknown } }).token
      const c = token?.chain
      if (isChainEnumString(c)) {
        return c as ChainEnum
      }
    }
  }

  const offRamp = d.offRampTransfer as { token?: { chain?: unknown } } | undefined
  const offC = offRamp?.token?.chain
  if (isChainEnumString(offC)) {
    return offC as ChainEnum
  }

  const onRamp = d.onRampTransfer as { token?: { chain?: unknown } } | undefined
  const onC = onRamp?.token?.chain
  if (isChainEnumString(onC)) {
    return onC as ChainEnum
  }

  const inputToken = d.inputToken as { chain?: unknown } | undefined
  if (inputToken && isChainEnumString(inputToken.chain)) {
    return inputToken.chain as ChainEnum
  }
  const outputToken = d.outputToken as { chain?: unknown } | undefined
  if (outputToken && isChainEnumString(outputToken.chain)) {
    return outputToken.chain as ChainEnum
  }

  return null
}
/**
 * Type definitions for AssetChange resolver
 * Based on the AssetChange union type
 */
export interface AssetChangeParent {
  nftStandard?: string
  tokenStandard?: string
  operatorAddress?: string
  approvedAddress?: string
  sender?: string
  recipient?: string
  serviceProvider?: OffRampServiceProvider
  destinationCurrency?: string
  sourceCurrency?: string
  onRampTransfer?: ResolversParentTypes['OnRampTransfer']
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
 * Resolve AssetChange union type
 * Determines the concrete type based on object properties
 *
 * Priority order:
 * 1. NFT types (NftApproveForAll, NftApproval, NftTransfer)
 * 2. Token approval types (TokenApproval)
 * 3. Ramp transfer types (OffRampTransfer, OnRampTransfer)
 * 4. Token transfer (TokenTransfer)
 *
 * @param obj - AssetChange parent object
 * @returns Concrete type name or null if cannot determine
 */
function resolveAssetChangeType(
  obj: AssetChangeParent | undefined | null
): 'TokenTransfer' | 'NftTransfer' | 'OnRampTransfer' | 'TokenApproval' | 'NftApproval' | 'NftApproveForAll' | 'OffRampTransfer' | null {
  if (!obj || typeof obj !== 'object') {
    return null
  }

  // ===== NFT-related types (check first) =====
  if (hasStringProperty(obj, 'nftStandard')) {
    // NftApproveForAll: has nftStandard AND operatorAddress
    if (hasStringProperty(obj, 'operatorAddress')) {
      return 'NftApproveForAll'
    }

    // NftApproval: has nftStandard AND approvedAddress (but not operatorAddress)
    if (hasStringProperty(obj, 'approvedAddress')) {
      return 'NftApproval'
    }

    // NftTransfer: has nftStandard AND both sender and recipient
    if (hasStringProperty(obj, 'sender') && hasStringProperty(obj, 'recipient')) {
      return 'NftTransfer'
    }
  }

  // ===== Token-related types =====
  if (hasStringProperty(obj, 'tokenStandard')) {
    // TokenApproval: has tokenStandard AND approvedAddress (but not sender/recipient)
    if (hasStringProperty(obj, 'approvedAddress') && !hasStringProperty(obj, 'sender')) {
      return 'TokenApproval'
    }

    // Ramp transfer types: has tokenStandard AND serviceProvider
    // Note: serviceProvider is required for both OnRampTransfer and OffRampTransfer
    if (hasObjectProperty(obj, 'serviceProvider')) {
      // OffRampTransfer: has destinationCurrency (optional in schema, but presence indicates type)
      // Check destinationCurrency first as it's more specific
      if (hasStringProperty(obj, 'destinationCurrency')) {
        return 'OffRampTransfer'
      }

      // OnRampTransfer: has sourceCurrency (optional in schema, but presence indicates type)
      // Note: sourceCurrency can be null/undefined in schema, but if present, it indicates OnRampTransfer
      if (hasStringProperty(obj, 'sourceCurrency')) {
        return 'OnRampTransfer'
      }

      // Fallback: If serviceProvider exists but no currency field, check for other OnRampTransfer indicators
      // Some data sources might have onRampTransfer nested object (for compatibility)
      if (hasObjectProperty(obj, 'onRampTransfer')) {
        const onRampTransfer = obj.onRampTransfer as Record<string, unknown>
        if (hasStringProperty(onRampTransfer, 'sourceCurrency')) {
          return 'OnRampTransfer'
        }
      }

      // If serviceProvider exists but no currency indicators, we cannot determine ramp type
      // Continue to check for TokenTransfer below
    }

    // TokenTransfer: has tokenStandard AND both sender and recipient (but not approvedAddress)
    // This should be checked last to avoid conflicts with ramp transfers
    if (
      hasStringProperty(obj, 'sender') &&
      hasStringProperty(obj, 'recipient') &&
      !hasStringProperty(obj, 'approvedAddress') &&
      !hasObjectProperty(obj, 'serviceProvider') // Ensure it's not a ramp transfer
    ) {
      return 'TokenTransfer'
    }
  }

  // Cannot determine type
  return null
}

/**
 * AssetActivity parent type
 */
export interface AssetActivityParent {
  id?: string
  timestamp?: number
  chain?: string
  hash?: string
  transaction?: { hash?: string }
  [key: string]: unknown
}

/**
 * Generate ID for AssetActivity
 * Format: "assetActivity:{chain}:{hash}:{timestamp}:{randomString}" or "assetActivity:{hash}:{timestamp}:{randomString}" if available
 *
 * @param parent - AssetActivity parent object
 * @returns Generated ID string
 */
function generateAssetActivityId(parent: AssetActivityParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `assetActivity:${timestamp}:${randomString}`
  }

  // If id already exists, return it
  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  // Generate from hash (most reliable identifier)
  const hash = parent.hash || parent.transaction?.hash
  if (hash && typeof hash === 'string') {
    const chain = parent.chain || 'unknown'
    const timestamp = parent.timestamp !== undefined && parent.timestamp !== null
      ? (typeof parent.timestamp === 'number' ? parent.timestamp : parseInt(String(parent.timestamp), 10))
      : Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `assetActivity:${chain}:${hash.toLowerCase()}:${timestamp}:${randomString}`
  }

  // Fallback: generate unique ID
  const timestamp = Number(generateTimestamp('unix'))
  const randomString = Math.random().toString(36).substring(2, 9)
  return `assetActivity:${timestamp}:${randomString}`
}

export const AssetActivityResolvers = {
  AssetChange: {
    __resolveType: (obj: ResolversParentTypes['AssetChange']) => resolveAssetChangeType(obj as AssetChangeParent),
  },

  AssetActivity: {
    id: (parent: ResolversParentTypes['AssetActivity']) =>
      generateAssetActivityId(parent as AssetActivityParent),

    /**
     * Schema: chain: Chain! — must never be null (fixes cache/partial parents and legacy payloads).
     */
    chain: (parent: ResolversParentTypes['AssetActivity']): ChainEnum => {
      if (!parent) {
        return ChainEnum.UnknownChain
      }
      const p = parent as AssetActivityParent
      if (isChainEnumString(p.chain)) {
        return p.chain as ChainEnum
      }
      const fromDetails = chainFromActivityDetails(
        (parent as { details?: unknown }).details,
      )
      if (fromDetails) {
        return fromDetails
      }
      getLogger().debug('AssetActivity.chain: missing chain; using UNKNOWN_CHAIN', {
        id: (parent as { id?: string }).id,
      })
      return ChainEnum.UnknownChain
    },

    /**
     * Resolve AssetActivity.timestamp field
     * Schema: timestamp: Int! (non-nullable)
     *
     * Ensures timestamp is always a valid integer (Unix timestamp in seconds)
     * If timestamp is missing or invalid, returns current timestamp as fallback
     *
     * @param {ResolversParentTypes['AssetActivity']} parent - AssetActivity parent object
     * @returns {number} Valid timestamp in seconds (Unix timestamp)
     */
    timestamp: (parent: ResolversParentTypes['AssetActivity']): number => {
      if (!parent) {
        // If parent is null/undefined, return current timestamp
        return getCurrentUnixTimestamp()
      }

      let timestamp = (parent as AssetActivityParent).timestamp

      // If timestamp is missing, use current timestamp
      if (timestamp === null || timestamp === undefined) {
        return getCurrentUnixTimestamp()
      }

      // Validate timestamp is a valid number
      if (typeof timestamp !== 'number') {
        // Try to parse as number
        const parsed = typeof timestamp === 'string' ? parseInt(timestamp, 10) : Number(timestamp)
        if (isNaN(parsed) || !isFinite(parsed)) {
          return getCurrentUnixTimestamp()
        }
        timestamp = parsed
      }

      // Validate timestamp is not NaN or Infinity
      if (isNaN(timestamp) || !isFinite(timestamp) || timestamp <= 0) {
        return getCurrentUnixTimestamp()
      }

      // Ensure timestamp is in seconds (not milliseconds)
      // If timestamp > 1e12, it's likely in milliseconds, convert to seconds
      if (timestamp > 1e12) {
        timestamp = Math.floor(timestamp / 1000)
      }

      // Ensure timestamp is an integer (Unix timestamp should be in seconds)
      return Math.floor(timestamp)
    },

    /**
     * Resolve AssetActivity.transaction field (deprecated but required)
     * Schema: transaction: Transaction! (non-nullable, deprecated)
     *
     * Creates a Transaction object from the AssetActivity's details
     * Falls back to minimal Transaction if details are not available
     *
     * @param {ResolversParentTypes['AssetActivity']} parent - AssetActivity parent object
     * @returns {ResolversParentTypes['Transaction']} Transaction object
     */
    transaction: (parent: ResolversParentTypes['AssetActivity']): ResolversParentTypes['Transaction'] => {
      if (!parent) {
        // Return minimal Transaction as fallback
        return {
          id: `transaction_${getCurrentTimestamp()}`,
          blockNumber: 0,
          from: '',
          to: '',
          hash: '',
          nonce: 0,
          status: TransactionStatusEnum.Confirmed,
          __typename: GraphQLTypename.Transaction,
        } as ResolversParentTypes['Transaction']
      }

      // Extract transaction info from details
      const details = (parent as { details?: ResolversParentTypes['ActivityDetails'] }).details
      const hash = details && typeof details === 'object' && 'hash' in details
        ? (details as { hash?: string }).hash
        : (parent as AssetActivityParent).hash || (parent as AssetActivityParent).transaction?.hash || ''

      const from = details && typeof details === 'object' && 'from' in details
        ? (details as { from?: string }).from || ''
        : ''

      const to = details && typeof details === 'object' && 'to' in details
        ? (details as { to?: string }).to || ''
        : ''

      const nonce = details && typeof details === 'object' && 'nonce' in details
        ? (details as { nonce?: number }).nonce || 0
        : 0

      // Get transaction status from details if available
      let status = TransactionStatusEnum.Confirmed
      if (details && typeof details === 'object' && 'transactionStatus' in details) {
        const transactionStatus = (details as { transactionStatus?: unknown }).transactionStatus
        if (transactionStatus === TransactionStatusEnum.Failed ||
            transactionStatus === TransactionStatusEnum.Pending ||
            transactionStatus === TransactionStatusEnum.Confirmed) {
          status = transactionStatus
        }
      }

      return {
        id: `transaction_${hash || getCurrentTimestamp()}`,
        blockNumber: 0, // Block number not available from PoolTransaction
        from: from || '',
        to: to || '',
        hash: hash || '',
        nonce: typeof nonce === 'number' ? nonce : 0,
        status,
        __typename: GraphQLTypename.Transaction,
      } as ResolversParentTypes['Transaction']
    },

    /**
     * Resolve AssetActivity.assetChanges field (deprecated but required)
     * Schema: assetChanges: [AssetChange]! (non-nullable array, deprecated)
     *
     * Extracts assetChanges from the AssetActivity's details
     * Returns empty array if details are not available
     *
     * @param {ResolversParentTypes['AssetActivity']} parent - AssetActivity parent object
     * @returns {ResolversParentTypes['AssetChange'][]} Array of AssetChange objects
     */
    assetChanges: (parent: ResolversParentTypes['AssetActivity']): ResolversParentTypes['AssetChange'][] => {
      if (!parent) {
        return []
      }

      // Extract assetChanges from details
      const details = (parent as { details?: ResolversParentTypes['ActivityDetails'] }).details
      if (details && typeof details === 'object' && 'assetChanges' in details) {
        const changes = (details as { assetChanges?: ResolversParentTypes['AssetChange'][] }).assetChanges
        if (Array.isArray(changes)) {
          return changes
        }
      }

      // Fallback: return empty array
      return []
    },
  },
}

