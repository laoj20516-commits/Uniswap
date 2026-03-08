/**
 * Pool Tick Resolvers
 *
 * Resolves pool tick types:
 * - V3PoolTick: V3 pool tick data with id resolver
 * - V4PoolTick: V4 pool tick data with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'
import type { GraphQLContext } from '../server.js'
import type { GraphQLResolveInfo } from 'graphql'

/**
 * Type definitions for Pool Tick resolvers
 */

/**
 * V3PoolTick parent type
 */
export interface V3PoolTickParent {
  id?: string
  tickIdx?: number
  poolId?: string
  [key: string]: unknown
}

/**
 * V4PoolTick parent type
 */
export interface V4PoolTickParent {
  id?: string
  tickIdx?: number
  poolId?: string
  [key: string]: unknown
}

/**
 * Generate ID for V3PoolTick
 * Format: "v3Tick:{poolId}:{tickIdx}" or use existing id
 *
 * @param parent - V3PoolTick parent object
 * @returns Generated ID string
 */
function generateV3PoolTickId(parent: V3PoolTickParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `v3Tick:${timestamp}:${randomString}`
  }

  // If id already exists, return it
  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  // Generate from poolId and tickIdx
  const poolId = parent.poolId || 'unknown'
  const tickIdx = parent.tickIdx !== undefined && parent.tickIdx !== null
    ? (typeof parent.tickIdx === 'number' ? parent.tickIdx : parseInt(String(parent.tickIdx), 10))
    : null

  if (tickIdx !== null && !isNaN(tickIdx)) {
    return `v3Tick:${poolId}:${tickIdx}`
  }

  // Fallback: generate unique ID
  return `v3Tick:${String(generateTimestamp('unix'))}`
}

/**
 * Generate ID for V4PoolTick
 * Format: "v4Tick:{poolId}:{tickIdx}" or use existing id
 *
 * @param parent - V4PoolTick parent object
 * @returns Generated ID string
 */
function generateV4PoolTickId(parent: V4PoolTickParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `v4Tick:${timestamp}:${randomString}`
  }

  // If id already exists, return it
  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  // Generate from poolId and tickIdx
  const poolId = parent.poolId || 'unknown'
  const tickIdx = parent.tickIdx !== undefined && parent.tickIdx !== null
    ? (typeof parent.tickIdx === 'number' ? parent.tickIdx : parseInt(String(parent.tickIdx), 10))
    : null

  if (tickIdx !== null && !isNaN(tickIdx)) {
    return `v4Tick:${poolId}:${tickIdx}`
  }

  // Fallback: generate unique ID
  return `v4Tick:${String(generateTimestamp('unix'))}`
}

export const PoolTickResolvers = {
  V3PoolTick: {
    id: (
      parent: ResolversParentTypes['V3PoolTick'],
      _args: unknown,
      _graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo
    ): ResolversParentTypes['V3PoolTick']['id'] =>
      generateV3PoolTickId(parent as V3PoolTickParent),
  },

  V4PoolTick: {
    id: (
      parent: ResolversParentTypes['V4PoolTick'],
      _args: unknown,
      _graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo
    ): ResolversParentTypes['V4PoolTick']['id'] =>
      generateV4PoolTickId(parent as V4PoolTickParent),
  },
}

