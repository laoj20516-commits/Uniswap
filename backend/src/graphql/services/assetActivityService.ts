/**
 * Asset Activity Service
 *
 * Service for converting PoolTransaction to AssetActivity format
 * Handles transformation of pool transactions (SWAP, ADD, REMOVE) to GraphQL AssetActivity type
 */

import type { Chain } from '../../types/chain.js'
import type { Currency, TransactionType, TransactionDirection, ActivityType, PoolTransactionType } from '../../types/graphql.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { TransactionType as TransactionTypeEnum, TransactionStatus as TransactionStatusEnum, TransactionDirection as TransactionDirectionEnum, TokenStandard as TokenStandardEnum, ActivityType as ActivityTypeEnum, PoolTransactionType as PoolTransactionTypeEnum, Currency as CurrencyEnum, GraphQLTypename } from '../../types/graphql.js'
import type { PoolTransaction } from './transactionsService.js'
import logger from '../../utils/logger.js'
import { getCurrentTimestamp, getCurrentUnixTimestamp } from '../../services/time-helpers/index.js'

/**
 * Map PoolTransactionType to TransactionType
 */
function mapPoolTransactionTypeToTransactionType(
  poolTransactionType: PoolTransactionType
): TransactionType {
  switch (poolTransactionType) {
    case PoolTransactionTypeEnum.Swap:
      return TransactionTypeEnum.Swap
    case PoolTransactionTypeEnum.Add:
      return TransactionTypeEnum.Mint // Adding liquidity is considered Mint
    case PoolTransactionTypeEnum.Remove:
      return TransactionTypeEnum.Withdraw // Removing liquidity is considered Withdraw
    default:
      return TransactionTypeEnum.Unknown // Default to Unknown if unknown type
  }
}

/**
 * Map PoolTransactionType to ActivityType (deprecated but required)
 */
function mapPoolTransactionTypeToActivityType(
  poolTransactionType: PoolTransactionType
): ActivityType {
  switch (poolTransactionType) {
    case PoolTransactionTypeEnum.Swap:
      return ActivityTypeEnum.Swap
    case PoolTransactionTypeEnum.Add:
      return ActivityTypeEnum.Mint
    case PoolTransactionTypeEnum.Remove:
      return ActivityTypeEnum.Withdraw
    default:
      return ActivityTypeEnum.Swap // Default to Swap if unknown type
  }
}

/**
 * Determine transaction direction for a token transfer
 * IN: Token coming into the account
 * OUT: Token going out of the account
 * Self: Token staying with the account (for swaps where both tokens are involved)
 */
function determineTransactionDirection(
  account: string,
  sender: string,
  recipient: string
): TransactionDirection {
  const accountLower = account.toLowerCase()
  const senderLower = sender.toLowerCase()
  const recipientLower = recipient.toLowerCase()

  if (senderLower === recipientLower && senderLower === accountLower) {
    return TransactionDirectionEnum.Self
  }
  if (recipientLower === accountLower) {
    return TransactionDirectionEnum.In
  }
  if (senderLower === accountLower) {
    return TransactionDirectionEnum.Out
  }
  // Default to Out (default transaction direction if no direction is determined)
  return TransactionDirectionEnum.Out
}

/**
 * Create Token object from PoolTransaction token data
 */
function createTokenFromPoolTransactionToken(
  token: PoolTransaction['token0'] | PoolTransaction['token1'],
  chain: Chain
): ResolversParentTypes['Token'] {
  return {
    id: token.id, // Use the token ID directly from PoolTransaction
    chain: token.chain || chain,
    address: token.address,
    symbol: token.symbol || undefined,
    name: token.name || undefined,
    decimals: token.decimals || undefined,
    standard: TokenStandardEnum.Erc20, // Pool tokens are typically ERC20
    __typename: GraphQLTypename.Token,
  } as ResolversParentTypes['Token']
}

/**
 * Create TokenTransfer AssetChange from PoolTransaction
 */
function createTokenTransfer(
  token: PoolTransaction['token0'] | PoolTransaction['token1'],
  quantity: string, // TokenTransfer.quantity is String! in GraphQL schema
  account: string,
  poolAddress: string, // Pool contract address (used as sender/recipient)
  chain: Chain,
  direction: TransactionDirection,
  usdValue?: { value: number | string | null | undefined; currency: Currency | undefined; id: string | undefined } | null | undefined
): ResolversParentTypes['TokenTransfer'] {
  const tokenObj = createTokenFromPoolTransactionToken(token, chain)

  // Create usdValue object with validation to prevent NaN/Infinity
  const usdValueObj = usdValue && usdValue.value !== null && usdValue.value !== undefined
    ? (() => {
        const numValue = typeof usdValue.value === 'number' ? usdValue.value : parseFloat(String(usdValue.value || 0))
        // Validate value is not NaN or Infinity
        if (isNaN(numValue) || !isFinite(numValue) || numValue < 0) {
          return undefined
        }
        const finalCurrency = usdValue.currency || CurrencyEnum.Usd
        return {
          id: usdValue.id || `${token.id}:usdValue:${finalCurrency}:${direction}:${quantity}:${getCurrentTimestamp()}`,
          value: numValue,
          currency: finalCurrency,
          __typename: GraphQLTypename.Amount,
        } as ResolversParentTypes['Amount']
      })()
    : undefined

  // Determine sender and recipient based on direction
  // For IN: token comes from pool to account (sender = pool, recipient = account)
  // For OUT: token goes from account to pool (sender = account, recipient = pool)
  const sender = direction === TransactionDirectionEnum.In ? poolAddress : account
  const recipient = direction === TransactionDirectionEnum.In ? account : poolAddress

  // Use determineTransactionDirection to validate the direction
  // This ensures consistency between the direction and sender/recipient
  const validatedDirection = determineTransactionDirection(account, sender, recipient)

  return {
    id: `${token.id}:transfer:${validatedDirection}:${poolAddress}:${tokenObj.id}:${getCurrentTimestamp()}`,
    tokenStandard: TokenStandardEnum.Erc20,
    asset: tokenObj,
    sender,
    recipient,
    quantity: quantity, // TokenTransfer.quantity is String! in GraphQL schema
    direction: validatedDirection, // Use validated direction
    transactedValue: usdValueObj,
    __typename: GraphQLTypename.TokenTransfer,
  } as ResolversParentTypes['TokenTransfer']
}

/**
 * Create ApplicationContract from protocol version
 *
 * @param protocolVersion - Protocol version (V2, V3, V4)
 * @param chain - Chain where the transaction occurred
 * @param poolAddress - Pool contract address (required for ApplicationContract)
 * @returns ApplicationContract object or undefined if poolAddress is missing
 */
function createApplicationContract(
  protocolVersion: string,
  chain: Chain,
  poolAddress: string
): ResolversParentTypes['ApplicationContract'] | undefined {
  // Validate pool address
  if (!poolAddress || poolAddress.trim() === '') {
    return undefined
  }

  // Map protocol version to contract name
  const contractName = protocolVersion === 'V2' ? 'Uniswap V2' : protocolVersion === 'V3' ? 'Uniswap V3' : protocolVersion === 'V4' ? 'Uniswap V4' : 'Uniswap'

  // Create ApplicationContract with required fields
  return {
    id: `application:${chain}:${poolAddress}:${protocolVersion}`,
    chain: chain,
    address: poolAddress,
    name: contractName,
    // icon is optional, we don't have icon data available
    icon: undefined,
    __typename: GraphQLTypename.ApplicationContract,
  } as ResolversParentTypes['ApplicationContract']
}

/**
 * Convert PoolTransaction to AssetActivity
 *
 * @param poolTransaction - Pool transaction to convert
 * @param poolAddress - Pool contract address (optional, will be derived if not provided)
 * @returns AssetActivity object or null if conversion fails
 */
export function convertPoolTransactionToAssetActivity(
  poolTransaction: PoolTransaction,
  poolAddress?: string
): ResolversParentTypes['AssetActivity'] | null {
  try {
    const transactionType = mapPoolTransactionTypeToTransactionType(poolTransaction.type)
    const activityType = mapPoolTransactionTypeToActivityType(poolTransaction.type)
    const account = poolTransaction.account

    // Validate account
    if (!account || account.trim() === '') {
      logger.debug('assetActivityService: Missing account address', {
        transactionId: poolTransaction.id,
      })
      return null
    }

    // Derive pool address from transaction ID if not provided
    // Pool transaction ID format is typically "chainId:poolAddress:transactionHash"
    const derivedPoolAddress = poolAddress || poolTransaction.id.split(':')[1] || account

    // Create asset changes based on transaction type
    const assetChanges: ResolversParentTypes['AssetChange'][] = []

    if (transactionType === TransactionTypeEnum.Swap) {
      // For swaps, create two TokenTransfers (token0 and token1)
      // In a swap, one token goes OUT (from account to pool) and one comes IN (from pool to account)
      // We assume token0 is the input (OUT) and token1 is the output (IN)
      // This is a simplification - in reality, we'd need to check the actual swap direction

      // Token0 transfer (input token - goes OUT from account)
      const token0Transfer = createTokenTransfer(
        poolTransaction.token0,
        poolTransaction.token0Quantity, // token0Quantity is string type
        account,
        derivedPoolAddress,
        poolTransaction.chain,
        TransactionDirectionEnum.Out,
        // Split USD value between tokens (simplified: 50/50)
        poolTransaction.usdValue ? {
          id: `${poolTransaction.id}:usdValue:token0:${getCurrentTimestamp()}`,
          value: poolTransaction.usdValue.value / 2,
          currency: poolTransaction.usdValue.currency || CurrencyEnum.Usd,
        } : undefined
      )
      assetChanges.push(token0Transfer)

      // Token1 transfer (output token - comes IN to account)
      const token1Transfer = createTokenTransfer(
        poolTransaction.token1,
        poolTransaction.token1Quantity, // token1Quantity is string type
        account,
        derivedPoolAddress,
        poolTransaction.chain,
        TransactionDirectionEnum.In,
        // Split USD value between tokens (simplified: 50/50)
        poolTransaction.usdValue ? {
          id: `${poolTransaction.id}:usdValue:token1:${getCurrentTimestamp()}`,
          value: poolTransaction.usdValue.value / 2,
          currency: poolTransaction.usdValue.currency || CurrencyEnum.Usd,
        } : undefined
      )
      assetChanges.push(token1Transfer)
    } else if (transactionType === TransactionTypeEnum.Mint) {
      // For ADD (MINT), both tokens are added to the pool
      // Both tokens go OUT from the account
      const token0Transfer = createTokenTransfer(
        poolTransaction.token0,
        poolTransaction.token0Quantity, // token0Quantity is string type
        account,
        derivedPoolAddress,
        poolTransaction.chain,
        TransactionDirectionEnum.Out,
        poolTransaction.usdValue ? {
          id: `${poolTransaction.id}:usdValue:token0:${getCurrentTimestamp()}`,
          value: poolTransaction.usdValue.value / 2,
          currency: poolTransaction.usdValue.currency || CurrencyEnum.Usd,
        } : undefined
      )
      assetChanges.push(token0Transfer)

      const token1Transfer = createTokenTransfer(
        poolTransaction.token1,
        poolTransaction.token1Quantity, // token1Quantity is string type
        account,
        derivedPoolAddress,
        poolTransaction.chain,
        TransactionDirectionEnum.Out,
        poolTransaction.usdValue ? {
          id: `${poolTransaction.id}:usdValue:token1:${getCurrentTimestamp()}`,
          value: poolTransaction.usdValue.value / 2,
          currency: poolTransaction.usdValue.currency || CurrencyEnum.Usd,
        } : undefined
      )
      assetChanges.push(token1Transfer)
    } else if (transactionType === TransactionTypeEnum.Withdraw) {
      // For REMOVE (WITHDRAW), both tokens are removed from the pool
      // Both tokens come IN to the account
      const token0Transfer = createTokenTransfer(
        poolTransaction.token0,
        poolTransaction.token0Quantity, // token0Quantity is string type
        account,
        derivedPoolAddress,
        poolTransaction.chain,
        TransactionDirectionEnum.In,
        poolTransaction.usdValue ? {
          id: `${poolTransaction.id}:usdValue:token0:${getCurrentTimestamp()}`,
          value: poolTransaction.usdValue.value / 2,
          currency: poolTransaction.usdValue.currency || CurrencyEnum.Usd,
        } : undefined
      )
      assetChanges.push(token0Transfer)

      const token1Transfer = createTokenTransfer(
        poolTransaction.token1,
        poolTransaction.token1Quantity, // token1Quantity is string type
        account,
        derivedPoolAddress,
        poolTransaction.chain,
        TransactionDirectionEnum.In,
        poolTransaction.usdValue ? {
          id: `${poolTransaction.id}:usdValue:token1:${getCurrentTimestamp()}`,
          value: poolTransaction.usdValue.value / 2,
          currency: poolTransaction.usdValue.currency || CurrencyEnum.Usd,
        } : undefined
      )
      assetChanges.push(token1Transfer)
    }

    if (assetChanges.length === 0) {
      logger.debug('assetActivityService: No asset changes created for transaction', {
        transactionId: poolTransaction.id,
        type: poolTransaction.type,
      })
      return null
    }

    // Create TransactionDetails
    const transactionDetails: ResolversParentTypes['TransactionDetails'] = {
      id: `transaction_${poolTransaction.id}`,
      type: transactionType,
      assetChanges,
      from: account,
      to: derivedPoolAddress || account, // Use pool address as 'to', fallback to account
      hash: poolTransaction.hash,
      status: TransactionStatusEnum.Confirmed, // Deprecated but required
      transactionStatus: TransactionStatusEnum.Confirmed, // Assume confirmed for historical transactions
      nonce: 0, // Nonce is not available in PoolTransaction, use 0 as default
      application: createApplicationContract(poolTransaction.protocolVersion, poolTransaction.chain, derivedPoolAddress),
      __typename: GraphQLTypename.TransactionDetails,
    } as ResolversParentTypes['TransactionDetails']

    // Validate and normalize timestamp (required field, cannot be null)
    // Schema: timestamp: Int! (non-nullable)
    let timestamp: number = poolTransaction.timestamp || 0

    // If timestamp is invalid, use current timestamp as fallback
    if (typeof timestamp !== 'number' || isNaN(timestamp) || !isFinite(timestamp) || timestamp <= 0) {
      logger.warn('assetActivityService: Invalid timestamp in PoolTransaction, using current timestamp', {
        transactionId: poolTransaction.id,
        originalTimestamp: poolTransaction.timestamp,
      })
      timestamp = getCurrentUnixTimestamp() // Current timestamp in seconds
    } else {
      // Ensure timestamp is in seconds (not milliseconds)
      // If timestamp > 1e12, it's likely in milliseconds, convert to seconds
      if (timestamp > 1e12) {
        timestamp = Math.floor(timestamp / 1000)
      }
      // Ensure timestamp is an integer
      timestamp = Math.floor(timestamp)
    }

    // Create AssetActivity
    const assetActivity: ResolversParentTypes['AssetActivity'] = {
      id: `activity_${poolTransaction.id}`,
      timestamp, // Now guaranteed to be a valid non-null integer
      type: activityType, // Deprecated but required
      chain: poolTransaction.chain,
      details: transactionDetails,
      addresses: [account, derivedPoolAddress].filter((addr): addr is string => !!addr),
      __typename: GraphQLTypename.AssetActivity,
    } as ResolversParentTypes['AssetActivity']

    return assetActivity
  } catch (error) {
    logger.error('assetActivityService: Error converting PoolTransaction to AssetActivity', {
      error: error instanceof Error ? error.message : String(error),
      transactionId: poolTransaction.id,
    })
    return null
  }
}

/**
 * Convert multiple PoolTransactions to AssetActivities
 *
 * @param poolTransactions - Array of pool transactions to convert
 * @param poolAddress - Pool contract address (optional)
 * @returns Array of AssetActivity objects (null entries are filtered out)
 */
export function convertPoolTransactionsToAssetActivities(
  poolTransactions: PoolTransaction[],
  poolAddress?: string
): ResolversParentTypes['AssetActivity'][] {
  return poolTransactions
    .map((tx) => convertPoolTransactionToAssetActivity(tx, poolAddress))
    .filter((activity): activity is ResolversParentTypes['AssetActivity'] => activity !== null)
}

