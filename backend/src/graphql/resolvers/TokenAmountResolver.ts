/**
 * Token Amount Resolver
 *
 * Resolves TokenAmount type with id resolver
 */

import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import type { Currency } from '../../types/graphql.js'
import { Currency as CurrencyEnum } from '../../types/graphql.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'
/**
 * TokenAmount parent type
 * Based on schema: TokenAmount has value (String!), currency (Currency!)
 */
export interface TokenAmountParent {
  id?: string
  value?: string // Schema: value: String!c
  currency?: Currency // Schema: currency: Currency!
  [key: string]: unknown
}

/**
 * Generate ID for TokenAmount
 * Format: "tokenAmount:{currency}:{value}" or use existing id
 * Based on schema: TokenAmount has value (String!) and currency (Currency!)
 *
 * @param parent - TokenAmount parent object
 * @returns Generated ID string
 */
function generateTokenAmountId(parent: TokenAmountParent | undefined | null): string {
  if (!parent || typeof parent !== 'object') {
    const timestamp = Number(generateTimestamp('unix'))
    const randomString = Math.random().toString(36).substring(2, 9)
    return `tokenAmount:${timestamp}:${randomString}`
  }

  // If id already exists, return it
  if ('id' in parent && typeof parent.id === 'string' && parent.id) {
    return parent.id
  }

  // Generate from currency and value and timestamp (all fields required in schema)
  const currency = parent.currency || CurrencyEnum.Usd
  const value = parent.value || '0'
  const timestamp = Number(generateTimestamp('unix'))
  const randomString = Math.random().toString(36).substring(2, 9)
  return `tokenAmount:${currency}:${value}:${timestamp}:${randomString}`
}

export const TokenAmountResolvers = {
  TokenAmount: {
    id: (parent: ResolversParentTypes['TokenAmount']) =>
      generateTokenAmountId(parent as unknown as TokenAmountParent),
  },
}

