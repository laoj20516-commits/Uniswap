import { ApolloError } from '@apollo/client'
import type { MockedResponse } from '@apollo/client/testing'
import { act, waitFor } from '@testing-library/react'
import { useAllTransactions } from 'graphql/data/useAllTransactions'
import useIsWindowVisible from 'hooks/useIsWindowVisible'
import { flushMockedApolloMacrotasks, waitForInAct } from 'test-utils/apolloMockFlush'
import { apolloMockedResponse } from 'test-utils/apolloMockResponse'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import {
  createGqlPoolTx,
  exploreProtocolTransactionsVariables,
  matchesExploreProtocolTransactionsVariables,
} from 'uniswap/src/test/fixtures/gql/poolTransactions'
import {
  Chain,
  ProtocolVersion,
  V2TransactionsDocument,
  V3TransactionsDocument,
  V4TransactionsDocument,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

jest.mock('hooks/useIsWindowVisible', () => ({
  __esModule: true,
  default: jest.fn(() => true),
}))

const chain = Chain.Ethereum
const first = 20
const listVariables = exploreProtocolTransactionsVariables(chain, first)

function v4TransactionsMock(
  match: (variables: Record<string, unknown>) => boolean,
  transactions: ReturnType<typeof createGqlPoolTx>[],
): MockedResponse {
  return {
    request: { query: V4TransactionsDocument },
    variableMatcher: match,
    maxUsageCount: Number.MAX_SAFE_INTEGER,
    result: { data: { v4Transactions: transactions } },
  }
}

describe('useAllTransactions', () => {
  beforeEach(() => {
    jest.mocked(useIsWindowVisible).mockReturnValue(true)
  })

  it('should expose errorV4 as ApolloError when the v4 query fails', async () => {
    const apolloError = new ApolloError({ errorMessage: 'v4 transactions failed' })
    const { result } = await renderHookAndFlush(() => useAllTransactions(chain), {
      apolloMocks: [
        {
          request: { query: V4TransactionsDocument, variables: listVariables },
          error: apolloError,
          maxUsageCount: Number.MAX_SAFE_INTEGER,
        },
        apolloMockedResponse({
          query: V3TransactionsDocument,
          variables: listVariables,
          result: { data: { v3Transactions: [] } },
        }),
        apolloMockedResponse({
          query: V2TransactionsDocument,
          variables: listVariables,
          result: { data: { v2Transactions: [] } },
        }),
      ],
    })

    await flushMockedApolloMacrotasks()
    await waitForInAct(() => result.current.loading === false)
    expect(result.current.errorV4).toBeInstanceOf(ApolloError)
    expect(result.current.errorV4).toBe(apolloError)
    expect(result.current.errorV2).toBeUndefined()
    expect(result.current.errorV3).toBeUndefined()
  })

  it('should call onComplete from loadMore when all protocol lists are still empty', async () => {
    const { result } = await renderHookAndFlush(() => useAllTransactions(chain), {
      apolloMocks: [
        apolloMockedResponse({
          query: V4TransactionsDocument,
          variables: listVariables,
          result: { data: { v4Transactions: [] } },
        }),
        apolloMockedResponse({
          query: V3TransactionsDocument,
          variables: listVariables,
          result: { data: { v3Transactions: [] } },
        }),
        apolloMockedResponse({
          query: V2TransactionsDocument,
          variables: listVariables,
          result: { data: { v2Transactions: [] } },
        }),
      ],
    })

    await flushMockedApolloMacrotasks()
    await waitForInAct(() => result.current.loading === false)

    const onComplete = jest.fn()
    act(() => {
      result.current.loadMore({ onComplete })
    })
    expect(onComplete).toHaveBeenCalledTimes(1)
  })

  it('should keep loading while hidden and complete loadMore without fetching', async () => {
    jest.mocked(useIsWindowVisible).mockReturnValue(false)
    const { result } = await renderHookAndFlush(() => useAllTransactions(chain), {
      apolloMocks: [],
    })

    expect(result.current.loading).toBe(true)
    expect(result.current.transactions).toEqual([])

    const onComplete = jest.fn()
    act(() => {
      result.current.loadMore({ onComplete })
    })
    expect(onComplete).toHaveBeenCalledTimes(1)
  })

  it('should loadMore only the protocol that already has rows (no cursor: undefined on empty lists)', async () => {
    const tx1 = createGqlPoolTx({
      chain,
      protocolVersion: ProtocolVersion.V4,
      timestamp: 1_700_000_100,
      hash: '0xv4a',
    })
    const tx2 = createGqlPoolTx({
      chain,
      protocolVersion: ProtocolVersion.V4,
      timestamp: 1_700_000_050,
      hash: '0xv4b',
    })
    const initialMatch = matchesExploreProtocolTransactionsVariables(chain, first)
    const page2Match = matchesExploreProtocolTransactionsVariables(chain, first, {
      cursor: 1_700_000_100,
    })

    const { result } = await renderHookAndFlush(() => useAllTransactions(chain), {
      apolloMocks: [
        v4TransactionsMock(page2Match, [tx2]),
        v4TransactionsMock(initialMatch, [tx1]),
        apolloMockedResponse({
          query: V3TransactionsDocument,
          variables: listVariables,
          result: { data: { v3Transactions: [] } },
        }),
        apolloMockedResponse({
          query: V2TransactionsDocument,
          variables: listVariables,
          result: { data: { v2Transactions: [] } },
        }),
      ],
    })

    await flushMockedApolloMacrotasks()
    await waitForInAct(() => result.current.loading === false)
    expect(result.current.transactions).toHaveLength(1)

    await act(async () => {
      result.current.loadMore({})
      await flushMockedApolloMacrotasks()
    })

    await waitFor(() => expect(result.current.transactions).toHaveLength(2), { timeout: 10_000 })
    expect(result.current.transactions.map((t) => t.hash)).toEqual(['0xv4a', '0xv4b'])
  })
})
