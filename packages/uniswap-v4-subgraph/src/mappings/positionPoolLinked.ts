import { PositionPoolLinked as PositionPoolLinkedEvent } from '../types/PositionManager/PositionManager'
import { linkPositionToPool } from '../utils/positionPoolLink'

/**
 * Handle PositionPoolLinked(tokenId, poolId) event emitted by PositionManager.
 * This explicit event allows Position-Pool linking even when Subscription and
 * ModifyLiquidity occur in different transactions.
 */
export function handlePositionPoolLinked(event: PositionPoolLinkedEvent): void {
  handlePositionPoolLinkedHelper(event)
}

export function handlePositionPoolLinkedHelper(event: PositionPoolLinkedEvent): void {
  const tokenId = event.params.tokenId
  const poolId = event.params.poolId.toHexString()

  linkPositionToPool(tokenId, poolId)
}
