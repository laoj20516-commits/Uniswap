/**
 * Off Ramp Service Provider Resolver
 *
 * Resolves OffRampServiceProvider type with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'
import type { GraphQLContext } from '../server.js'
import type { GraphQLResolveInfo } from 'graphql'
/**
 * OffRampServiceProvider parent type
 */
export interface OffRampServiceProviderParent {
  id?: string
  serviceProvider?: string
  name?: string
  url?: string
  [key: string]: unknown
}

/**
 * Generate ID for OffRampServiceProvider
 * Format: "offRampServiceProvider:{serviceProvider}" or use existing id
 *
 * @param parent - OffRampServiceProvider parent object
 * @returns Generated ID string
 */
function generateOffRampServiceProviderId(
  parent: OffRampServiceProviderParent | undefined | null
): string {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `offRampServiceProvider:${timestamp}:${randomString}`
  }

  // If id already exists, return it
  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  // Generate from serviceProvider (most reliable identifier)
  const serviceProvider = parent.serviceProvider || 'unknown'
  return `offRampServiceProvider:${serviceProvider.toLowerCase()}`
}

export const OffRampServiceProviderResolvers = {
  OffRampServiceProvider: {
    id: (parent: ResolversParentTypes['OffRampServiceProvider'], _args: unknown, _graphQLContext: GraphQLContext, _info?: GraphQLResolveInfo): ResolversParentTypes['OffRampServiceProvider']['id'] =>
      generateOffRampServiceProviderId(parent as OffRampServiceProviderParent),
  },
}

