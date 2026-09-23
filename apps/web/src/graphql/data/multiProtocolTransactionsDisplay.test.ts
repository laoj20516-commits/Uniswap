import { ApolloError } from '@apollo/client'
import { resolveMultiProtocolTransactionsDisplayError } from 'graphql/data/multiProtocolTransactionsDisplay'

describe('resolveMultiProtocolTransactionsDisplayError', () => {
  const baseOptions = {
    transactionsCount: 0,
    loading: false,
    dualLegacyFailureMessage: 'V2 and V3 failed',
    allProtocolsFailureMessage: 'All protocols failed',
  }

  it('should return undefined while loading', () => {
    expect(
      resolveMultiProtocolTransactionsDisplayError(
        { errorV4: new ApolloError({ errorMessage: 'v4' }) },
        { ...baseOptions, loading: true },
      ),
    ).toBeUndefined()
  })

  it('should return undefined when transactions are already shown', () => {
    expect(
      resolveMultiProtocolTransactionsDisplayError(
        { errorV4: new ApolloError({ errorMessage: 'v4' }) },
        { ...baseOptions, transactionsCount: 3 },
      ),
    ).toBeUndefined()
  })

  it('should keep dual V2+V3 legacy combined message', () => {
    const error = resolveMultiProtocolTransactionsDisplayError(
      {
        errorV2: new ApolloError({ errorMessage: 'v2' }),
        errorV3: new ApolloError({ errorMessage: 'v3' }),
      },
      baseOptions,
    )
    expect(error?.message).toBe('V2 and V3 failed')
  })

  it('should surface V4-only failure when the merged list is empty', () => {
    const errorV4 = new ApolloError({ errorMessage: 'v4 only' })
    const error = resolveMultiProtocolTransactionsDisplayError({ errorV4 }, baseOptions)
    expect(error).toBe(errorV4)
  })

  it('should combine message when multiple protocols fail with no rows', () => {
    const error = resolveMultiProtocolTransactionsDisplayError(
      {
        errorV3: new ApolloError({ errorMessage: 'v3' }),
        errorV4: new ApolloError({ errorMessage: 'v4' }),
      },
      baseOptions,
    )
    expect(error?.message).toBe('All protocols failed')
  })
})
