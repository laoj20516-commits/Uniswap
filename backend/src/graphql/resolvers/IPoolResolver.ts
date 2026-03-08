/**
 * IPool Resolver
 *
 * Resolves IPool interface type to determine concrete pool type (V2Pair, V3Pool, V4Pool)
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import type { ProtocolVersion } from '../../types/graphql.js'
/**
 * IPool parent type
 */
export interface IPoolParent {
  protocolVersion?: ProtocolVersion
  poolId?: string
  reserve0?: string | number
  [key: string]: unknown
}

/**
 * Determine IPool concrete type based on parent data
 * Checks protocolVersion and specific fields to identify pool type
 *
 * @param parent - IPool parent object
 * @returns Concrete type name: 'V2Pair', 'V3Pool', or 'V4Pool'
 */
function resolveIPoolType(parent: IPoolParent | undefined | null): 'V2Pair' | 'V3Pool' | 'V4Pool' {
  if (!parent || typeof parent !== 'object') {
    return 'V3Pool' // Default fallback
  }

  // Check protocolVersion first (most reliable indicator)
  if ('protocolVersion' in parent && typeof parent.protocolVersion === 'string') {
    const version = parent.protocolVersion.toUpperCase()
    if (version === 'V2') {
      return 'V2Pair'
    }
    if (version === 'V4') {
      return 'V4Pool'
    }
    if (version === 'V3') {
      return 'V3Pool'
    }
  }

  // Fallback: Check for V4-specific field (poolId)
  if ('poolId' in parent && parent.poolId) {
    return 'V4Pool'
  }

  // Fallback: Check for V2-specific field (reserve0)
  if ('reserve0' in parent && parent.reserve0 !== undefined && parent.reserve0 !== null) {
    return 'V2Pair'
  }

  // Default to V3Pool (most common type)
  return 'V3Pool'
}

export const IPoolResolvers = {
  IPool: {
    __resolveType: (parent: ResolversParentTypes['IPool']) => resolveIPoolType(parent as IPoolParent),
  },
}

