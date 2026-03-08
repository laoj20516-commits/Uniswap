/**
 * On Ramp Service Provider Resolver
 *
 * Resolves OnRampServiceProvider type with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'
import type { GraphQLContext } from '../server.js'
import type { GraphQLResolveInfo } from 'graphql'
/**
 * OnRampServiceProvider parent type
 */
export interface OnRampServiceProviderParent {
  id?: string
  serviceProvider?: string
  name?: string
  url?: string
  [key: string]: unknown
}

/**
 * Generate ID for OnRampServiceProvider
 * Format: "onRampServiceProvider:{serviceProvider}" or use existing id
 *
 * @param parent - OnRampServiceProvider parent object
 * @returns Generated ID string
 */
function generateOnRampServiceProviderId(
  parent: OnRampServiceProviderParent | undefined | null
): string {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `onRampServiceProvider:${timestamp}:${randomString}`
  }

  // If id already exists, return it
  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  // Generate from serviceProvider (most reliable identifier)
  const serviceProvider = parent.serviceProvider || 'unknown'
  return `onRampServiceProvider:${serviceProvider.toLowerCase()}`
}

export const OnRampServiceProviderResolvers = {
  OnRampServiceProvider: {
    id: (parent: ResolversParentTypes['OnRampServiceProvider'], _args: unknown, _graphQLContext: GraphQLContext, _info?: GraphQLResolveInfo): ResolversParentTypes['OnRampServiceProvider']['id'] =>
      generateOnRampServiceProviderId(parent as OnRampServiceProviderParent),
  },
}

