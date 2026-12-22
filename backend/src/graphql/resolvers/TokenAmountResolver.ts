/**
 * Token Amount Resolver
 *
 * Resolves TokenAmount type with id resolver.
 * Parent type is upstream ResolversParentTypes['TokenAmount'] (id, currency, value).
 */

import { generateTimestamp } from '../../services/time-helpers/index.js'
import { Currency as CurrencyEnum } from '../../types/graphql.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'

/**
 * Generate ID for TokenAmount
 * Format: "tokenAmount:{currency}:{value}:{timestamp}:{random}" or use existing id
 */
function generateTokenAmountId(
  parent: ResolversParentTypes['TokenAmount'] | undefined | null,
): string {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `tokenAmount:${timestamp}:${randomString}`
  }

  if (typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  const currency = parent.currency || CurrencyEnum.Usd
  const value = parent.value || '0'
  const timestamp = Number(generateTimestamp('unix'))
  const randomString = Math.random().toString(36).substring(2, 9)
  return `tokenAmount:${currency}:${value}:${timestamp}:${randomString}`
}

export const TokenAmountResolvers = {
  TokenAmount: {
    id: (parent: ResolversParentTypes['TokenAmount']) => generateTokenAmountId(parent),
  },
}
