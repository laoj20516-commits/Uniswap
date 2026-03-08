import { BigInt, ByteArray, Bytes, ethereum } from '@graphprotocol/graph-ts'

import { Position, Pool } from '../types/schema'
import { positionId } from './id'

// keccak256("Subscription(uint256,address)") - event topic for Subscription
const SUBSCRIPTION_TOPIC = Bytes.fromHexString(
  '0x9709492381f90bdc5938bb4e3b8e35b7e0eac8af058619e27191c5a40ce79fa9',
)

/**
 * Parse Subscription event log to extract tokenId.
 * Subscription(indexed uint256 tokenId, indexed address subscriber)
 * topics[0] = event signature
 * topics[1] = tokenId (padded to 32 bytes, big-endian)
 * topics[2] = subscriber (padded to 32 bytes)
 */
export function parseTokenIdFromSubscriptionLog(topics: Bytes[]): BigInt | null {
  if (topics.length < 2) {
    return null
  }
  // Ethereum topics are big-endian; BigInt.fromUnsignedBytes expects little-endian
  const reversed = topics[1].reverse()
  return BigInt.fromUnsignedBytes(changetype<ByteArray>(reversed))
}

/**
 * Link Position to Pool and update Position.pool.
 * Called when we correlate ModifyLiquidity (sender=PositionManager) with Subscription in same tx.
 */
export function linkPositionToPool(tokenId: BigInt, poolId: string): void {
  const posId = positionId(tokenId)
  let position = Position.load(posId)
  if (position === null) {
    // Position may not exist yet if Transfer hasn't been processed - create minimal
    position = new Position(posId)
    position.tokenId = tokenId
    position.owner = ''
    position.origin = ''
    position.createdAtTimestamp = BigInt.fromI32(0)
  }

  const pool = Pool.load(poolId)
  if (pool !== null) {
    position.pool = pool.id
    position.save()
  }
}

/**
 * Find tokenId from Subscription events in receipt logs that occur before the given logIndex.
 * When sender is PositionManager, Subscription typically precedes ModifyLiquidity in same tx.
 */
export function findTokenIdFromReceiptLogs(
  logs: Array<ethereum.Log>,
  positionManagerAddress: string,
  currentLogIndex: BigInt,
): BigInt | null {
  const pmAddrLower = positionManagerAddress.toLowerCase()
  let lastTokenId: BigInt | null = null

  for (let i = 0; i < logs.length; i++) {
    const log = logs[i]
    if (log.logIndex.ge(currentLogIndex)) {
      continue // only consider logs before ModifyLiquidity
    }
    if (log.address.toHexString().toLowerCase() != pmAddrLower) {
      continue
    }
    if (log.topics.length < 2) {
      continue
    }
    if (log.topics[0].toHexString() != SUBSCRIPTION_TOPIC.toHexString()) {
      continue
    }
    const tokenId = parseTokenIdFromSubscriptionLog(log.topics)
    if (tokenId !== null) {
      lastTokenId = tokenId
    }
  }

  return lastTokenId
}
