import { ApolloError } from '@apollo/client'

export type MultiProtocolTransactionErrors = {
  errorV2?: ApolloError
  errorV3?: ApolloError
  errorV4?: ApolloError
}

/**
 * When merged V2/V3/V4 lists produce no rows, decide if the table should show the error/skeleton state.
 *
 * - Still loading or already have rows → no blocking error.
 * - Legacy: both V2 and V3 failed → combined message (historical Explore / token tables).
 * - Otherwise: any single-protocol failure blocks the empty table (covers V4-only outage).
 * - Multiple failures → combined message.
 */
export function resolveMultiProtocolTransactionsDisplayError(
  errors: MultiProtocolTransactionErrors,
  options: {
    transactionsCount: number
    loading: boolean
    dualLegacyFailureMessage: string
    allProtocolsFailureMessage: string
  },
): ApolloError | undefined {
  const { errorV2, errorV3, errorV4 } = errors
  const { transactionsCount, loading, dualLegacyFailureMessage, allProtocolsFailureMessage } = options

  if (loading || transactionsCount > 0) {
    return undefined
  }

  if (errorV2 && errorV3) {
    return new ApolloError({ errorMessage: dualLegacyFailureMessage })
  }

  const activeErrors = [errorV2, errorV3, errorV4].filter((error): error is ApolloError => error != null)
  if (activeErrors.length === 1) {
    return activeErrors[0]
  }
  if (activeErrors.length >= 2) {
    return new ApolloError({ errorMessage: allProtocolsFailureMessage })
  }

  return undefined
}
