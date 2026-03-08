/**
 * Amount Change Resolver
 *
 * Resolves AmountChange type with id resolver
 * AmountChange represents a change in amount (absolute and percentage)
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'
/**
 * AmountChange parent type
 */
interface AmountChangeParent {
  id?: string
  percentage?: { id?: string; value?: number; currency?: string }
  absolute?: { id?: string; value?: number; currency?: string }
  [key: string]: unknown
}

/**
 * Generate ID for AmountChange
 * Format: "amountChange:{currency}:{timestamp}:{randomString}" or use existing id
 *
 * @param parent - AmountChange parent object
 * @returns Generated ID string
 */
function generateAmountChangeId(parent: AmountChangeParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `amountChange:${timestamp}:${randomString}`
  }

  // If id already exists, return it
  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  // Generate from absolute or percentage amount
  const currency = parent.absolute?.currency || parent.percentage?.currency || 'USD'
  const timestamp = Number(generateTimestamp('unix'))
  const randomString = Math.random().toString(36).substring(2, 9)
  return `amountChange:${currency}:${timestamp}:${randomString}`
}

export const AmountChangeResolvers = {
  AmountChange: {
    id: (parent: ResolversParentTypes['AmountChange']) =>
      generateAmountChangeId(parent as AmountChangeParent),
  },
}

