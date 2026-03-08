/**
 * Swap Order Details Resolver
 *
 * Resolves SwapOrderDetails type with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'
/**
 * SwapOrderDetails parent type
 */
export interface SwapOrderDetailsParent {
  id?: string
  hash?: string
  offerer?: string
  encodedOrder?: string
  swapOrderStatus?: string
  [key: string]: unknown
}

/**
 * Generate ID for SwapOrderDetails
 * Format: "swapOrder:{hash}" or "swapOrder:{offerer}:{hash}" or use existing id
 *
 * @param parent - SwapOrderDetails parent object
 * @returns Generated ID string
 */
function generateSwapOrderDetailsId(parent: SwapOrderDetailsParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `swapOrder:${timestamp}:${randomString}`
  }

  // If id already exists, return it
  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  // Generate from hash (most reliable identifier)
  if ('hash' in parent && typeof parent.hash === 'string' && parent.hash) {
    const hash = parent.hash.toLowerCase()
    // If offerer is available, include it for better uniqueness
    if ('offerer' in parent && typeof parent.offerer === 'string' && parent.offerer) {
      return `swapOrder:${parent.offerer.toLowerCase()}:${hash}`
    }
    return `swapOrder:${hash}`
  }

  // Generate from offerer and encodedOrder (if hash is not available)
  if (
    'offerer' in parent &&
    typeof parent.offerer === 'string' &&
    parent.offerer &&
    'encodedOrder' in parent &&
    typeof parent.encodedOrder === 'string' &&
    parent.encodedOrder
  ) {
    // Use first part of encodedOrder for uniqueness (avoid too long IDs)
    const orderPart = parent.encodedOrder.substring(0, 20)
    return `swapOrder:${parent.offerer.toLowerCase()}:${orderPart}`
  }

  // Fallback: generate unique ID
  return `swapOrder:${String(generateTimestamp('unix'))}`
}

export const SwapOrderDetailsResolvers = {
  SwapOrderDetails: {
    id: (parent: ResolversParentTypes['SwapOrderDetails']) =>
      generateSwapOrderDetailsId(parent as SwapOrderDetailsParent),
  },
}

