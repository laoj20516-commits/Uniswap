/**
 * Application Contract Resolver
 *
 * Resolves ApplicationContract type with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import type { Chain } from '../../types/chain.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'
/**
 * ApplicationContract parent type
 * Based on schema: ApplicationContract implements IContract with chain (Chain!), address (String!), name (String), icon (Image)
 * Chain is from ../../types/graphql.js
 */
export interface ApplicationContractParent {
  id?: string
  chain?: Chain // Schema: chain: Chain!
  address?: string // Schema: address: String!
  name?: string // Schema: name: String
  icon?: ResolversParentTypes['Image'] // Schema: icon: Image
  [key: string]: unknown
}

/**
 * Generate ID for ApplicationContract
 * Format: "applicationContract:{chain}:{address}:{timestamp}:{randomString}" or use existing id
 * Based on schema: ApplicationContract has chain (Chain!) and address (String!)
 *
 * @param parent - ApplicationContract parent object
 * @returns Generated ID string
 */
function generateApplicationContractId(parent: ApplicationContractParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `applicationContract:${timestamp}:${randomString}`
  }

  // If id already exists, return it
  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  // Generate from chain and address (both required in schema)
  const chain = parent.chain || 'unknown'
  const address = parent.address || 'unknown'
  const timestamp = Number(generateTimestamp('unix'))
  const randomString = Math.random().toString(36).substring(2, 9)
  return `applicationContract:${chain}:${address.toLowerCase()}:${timestamp}:${randomString}`
}

export const ApplicationContractResolvers = {
  ApplicationContract: {
    id: (parent: ResolversParentTypes['ApplicationContract']) =>
      generateApplicationContractId(parent as ApplicationContractParent),
  },
}

