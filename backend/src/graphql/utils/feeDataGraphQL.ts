/**
 * GraphQL FeeData normalization (official codegen alignment).
 *
 * Production / apps/web GraphQL types (`types-and-hooks.ts`):
 *   - Maybe<T> = T | undefined  (not null)
 *   - FeeData.buyFeeBps?: Maybe<Scalars['String']>  → string | undefined
 *
 * Local ingress (`dataSource.types.FeeData`, JSON, upstream passthrough) may use
 * explicit `null` on fields. Normalize at this boundary before resolver parents / cache.
 */
import type { FeeData as DataSourceFeeData } from '../../types/dataSource.types.js'
import type { FeeData } from '../../types/graphql.js'
import { GraphQLTypename } from '../../types/graphql.js'

/** Resolver parent FeeData after normalization; field resolvers skip re-validation. */
export type ValidatedGraphQLFeeData = FeeData & { _validated?: true }

/** Ingress: official GraphQL FeeData plus dataSource / JSON null fields. */
export type FeeDataIngress = DataSourceFeeData | FeeData

function nullToUndefined<T>(value: T | null | undefined): T | undefined {
  return value === null ? undefined : value
}

/**
 * Map ingress FeeData → official GraphQL FeeData (null → undefined, add __typename).
 */
export function normalizeFeeDataForGraphQL(
  feeData: FeeDataIngress | null | undefined,
): ValidatedGraphQLFeeData | undefined {
  if (!feeData) {
    return undefined
  }
  return {
    sellFeeBps: nullToUndefined(feeData.sellFeeBps),
    buyFeeBps: nullToUndefined(feeData.buyFeeBps),
    feeTakenOnTransfer: nullToUndefined(feeData.feeTakenOnTransfer),
    externalTransferFailed: nullToUndefined(feeData.externalTransferFailed),
    sellReverted: nullToUndefined(feeData.sellReverted),
    __typename: GraphQLTypename.FeeData,
    _validated: true,
  }
}

/** @deprecated Use normalizeFeeDataForGraphQL — same contract. */
export const asValidatedGraphQLFeeData = normalizeFeeDataForGraphQL

/** Skip empty local rows so E2E fixtures / getTokenFeeData can supply FoT bps. */
export function hasMeaningfulLocalFeeData(
  feeData:
    | {
        buyFeeBps?: string | null
        sellFeeBps?: string | null
        feeTakenOnTransfer?: boolean | null
      }
    | null
    | undefined,
): boolean {
  if (!feeData) {
    return false
  }
  const buy = typeof feeData.buyFeeBps === 'string' ? feeData.buyFeeBps.trim() : ''
  const sell = typeof feeData.sellFeeBps === 'string' ? feeData.sellFeeBps.trim() : ''
  if (buy !== '' && buy !== '0') {
    return true
  }
  if (sell !== '' && sell !== '0') {
    return true
  }
  return feeData.feeTakenOnTransfer === true
}
