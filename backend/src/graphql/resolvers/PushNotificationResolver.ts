/**
 * Push Notification Resolver
 *
 * Resolves PushNotification type with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'
import type { GraphQLContext } from '../server.js'
import type { GraphQLResolveInfo } from 'graphql'
/**
 * PushNotification parent type
 * Based on schema: PushNotification has contents (AWSJSON!), notifyAddress (String!), viewerHeader (AWSJSON!), signerHeader (AWSJSON!)
 */
export interface PushNotificationParent {
  id?: string
  notifyAddress?: string // Schema: notifyAddress: String!
  contents?: unknown // Schema: contents: AWSJSON!
  viewerHeader?: unknown // Schema: viewerHeader: AWSJSON!
  signerHeader?: unknown // Schema: signerHeader: AWSJSON!
  timestamp?: number
  [key: string]: unknown
}

/**
 * Generate ID for PushNotification
 * Format: "pushNotification:{notifyAddress}:{timestamp}" or use existing id
 * Based on schema: PushNotification has notifyAddress (String!)
 *
 * @param parent - PushNotification parent object
 * @returns Generated ID string
 */
export function generatePushNotificationId(parent: PushNotificationParent | undefined | null, _args: unknown, _graphQLContext: GraphQLContext, _info?: GraphQLResolveInfo): ResolversParentTypes['PushNotification']['id'] {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `pushNotification:${timestamp}:${randomString}`
  }

  // If id already exists, return it
  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  // Generate from notifyAddress (required in schema)
  const notifyAddress = parent.notifyAddress || 'unknown'
  const timestamp = parent.timestamp !== undefined && parent.timestamp !== null
    ? (typeof parent.timestamp === 'number' ? parent.timestamp : parseInt(String(parent.timestamp), 10))
    : Number(generateTimestamp('unix'))
  return `pushNotification:${notifyAddress.toLowerCase()}:${timestamp.toString(10).padStart(10, '0')}`
}

export const PushNotificationResolvers = {
  PushNotification: {
    id: (parent: ResolversParentTypes['PushNotification'], _args: unknown, _graphQLContext: GraphQLContext, _info?: GraphQLResolveInfo): ResolversParentTypes['PushNotification']['id'] =>
      generatePushNotificationId(parent as PushNotificationParent, _args, _graphQLContext, _info),
  },
}

