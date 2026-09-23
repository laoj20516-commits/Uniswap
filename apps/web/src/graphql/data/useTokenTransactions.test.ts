import { ApolloError } from '@apollo/client'
import type { MockedResponse } from '@apollo/client/testing'
import { act, waitFor } from '@testing-library/react'
import { useTokenTransactions } from 'graphql/data/useTokenTransactions'
import useIsWindowVisible from 'hooks/useIsWindowVisible'
import { flushMockedApolloMacrotasks, waitForInAct } from 'test-utils/apolloMockFlush'
import { apolloMockedResponse } from 'test-utils/apolloMockResponse'
import { mocked } from 'test-utils/mocked'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import {
  createGqlPoolTransactionToken,
  createGqlPoolTx,
  createGqlTokenProtocolTransactionsResult,
} from 'uniswap/src/test/fixtures/gql/poolTransactions'
import {
  ProtocolVersion,
  V2TokenTransactionsDocument,
  V3TokenTransactionsDocument,
  V4TokenTransactionsDocument,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { toGraphQLChain } from 'uniswap/src/features/chains/utils'

jest.mock('hooks/useIsWindowVisible', () => ({
  __esModule: true,
  default: jest.fn(() => true),
}))

jest.mock('uniswap/src/features/chains/hooks/useEnabledChains', () => ({
  ...jest.requireActual('uniswap/src/features/chains/hooks/useEnabledChains'),
  useEnabledChains: jest.fn(),
}))

const tokenAddress = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
const chain = toGraphQLChain(UniverseChainId.Mainnet)
const listVariables = {
  address: tokenAddress.toLowerCase(),
  chain,
  first: 25,
}

function tokenTxMock(
  query: typeof V4TokenTransactionsDocument,
  match: (variables: Record<string, unknown>) => boolean,
  txField: 'v2Transactions' | 'v3Transactions' | 'v4Transactions',
  transactions: ReturnType<typeof createGqlPoolTx>[],
): MockedResponse {
  return {
    request: { query },
    variableMatcher: match,
    maxUsageCount: Number.MAX_SAFE_INTEGER,
    result: createGqlTokenProtocolTransactionsResult({
      chain,
      address: listVariables.address,
      txField,
      transactions,
    }),
  }
}

describe('useTokenTransactions', () => {
  beforeEach(() => {
    jest.mocked(useIsWindowVisible).mockReturnValue(true)
    mocked(useEnabledChains).mockReturnValue({
      chains: [UniverseChainId.Mainnet],
      defaultChainId: UniverseChainId.Mainnet,
      isTestnetModeEnabled: false,
    } as ReturnType<typeof useEnabledChains>)
  })

  it('should expose errorV3 as ApolloError when the v3 query fails', async () => {
    const apolloError = new ApolloError({ errorMessage: 'v3 token transactions failed' })
    const { result } = await renderHookAndFlush(
      () => useTokenTransactions(tokenAddress, UniverseChainId.Mainnet),
      {
        apolloMocks: [
          {
            request: { query: V3TokenTransactionsDocument, variables: listVariables },
            error: apolloError,
            maxUsageCount: Number.MAX_SAFE_INTEGER,
          },
          apolloMockedResponse({
            query: V4TokenTransactionsDocument,
            variables: listVariables,
            result: createGqlTokenProtocolTransactionsResult({
              chain,
              address: listVariables.address,
              txField: 'v4Transactions',
              transactions: [],
            }),
          }),
          apolloMockedResponse({
            query: V2TokenTransactionsDocument,
            variables: listVariables,
            result: createGqlTokenProtocolTransactionsResult({
              chain,
              address: listVariables.address,
              txField: 'v2Transactions',
              transactions: [],
            }),
          }),
        ],
      },
    )

    await flushMockedApolloMacrotasks()
    await waitForInAct(() => result.current.loading === false)
    expect(result.current.errorV3).toBeInstanceOf(ApolloError)
    expect(result.current.errorV3).toBe(apolloError)
    expect(result.current.errorV2).toBeUndefined()
    expect(result.current.errorV4).toBeUndefined()
  })

  it('should call onComplete from loadMore when all protocol lists are still empty', async () => {
    const { result } = await renderHookAndFlush(
      () => useTokenTransactions(tokenAddress, UniverseChainId.Mainnet),
      {
        apolloMocks: [
          apolloMockedResponse({
            query: V4TokenTransactionsDocument,
            variables: listVariables,
            result: createGqlTokenProtocolTransactionsResult({
              chain,
              address: listVariables.address,
              txField: 'v4Transactions',
              transactions: [],
            }),
          }),
          apolloMockedResponse({
            query: V3TokenTransactionsDocument,
            variables: listVariables,
            result: createGqlTokenProtocolTransactionsResult({
              chain,
              address: listVariables.address,
              txField: 'v3Transactions',
              transactions: [],
            }),
          }),
          apolloMockedResponse({
            query: V2TokenTransactionsDocument,
            variables: listVariables,
            result: createGqlTokenProtocolTransactionsResult({
              chain,
              address: listVariables.address,
              txField: 'v2Transactions',
              transactions: [],
            }),
          }),
        ],
      },
    )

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
    const { result } = await renderHookAndFlush(
      () => useTokenTransactions(tokenAddress, UniverseChainId.Mainnet),
      { apolloMocks: [] },
    )

    expect(result.current.loading).toBe(true)
    expect(result.current.transactions).toEqual([])

    const onComplete = jest.fn()
    act(() => {
      result.current.loadMore({ onComplete })
    })
    expect(onComplete).toHaveBeenCalledTimes(1)
  })

  it('should loadMore only v4 when v2 and v3 lists are empty', async () => {
    const referenceToken = createGqlPoolTransactionToken(chain, listVariables.address, 'USDC')
    const tx1 = createGqlPoolTx({
      chain,
      protocolVersion: ProtocolVersion.V4,
      timestamp: 1_700_000_200,
      hash: '0xtokv4a',
      token0: referenceToken,
      token0Quantity: '10',
      token1Quantity: '-5',
    })
    const tx2 = createGqlPoolTx({
      chain,
      protocolVersion: ProtocolVersion.V4,
      timestamp: 1_700_000_100,
      hash: '0xtokv4b',
      token0: referenceToken,
      token0Quantity: '8',
      token1Quantity: '-4',
    })

    const initialMatch = (v: Record<string, unknown>) =>
      v.address === listVariables.address &&
      v.chain === chain &&
      v.first === 25 &&
      v.cursor === undefined
    const page2Match = (v: Record<string, unknown>) =>
      v.address === listVariables.address &&
      v.chain === chain &&
      v.first === 25 &&
      v.cursor === 1_700_000_200

    const { result } = await renderHookAndFlush(
      () => useTokenTransactions(tokenAddress, UniverseChainId.Mainnet),
      {
        apolloMocks: [
          tokenTxMock(V4TokenTransactionsDocument, page2Match, 'v4Transactions', [tx2]),
          tokenTxMock(V4TokenTransactionsDocument, initialMatch, 'v4Transactions', [tx1]),
          apolloMockedResponse({
            query: V3TokenTransactionsDocument,
            variables: listVariables,
            result: createGqlTokenProtocolTransactionsResult({
              chain,
              address: listVariables.address,
              txField: 'v3Transactions',
              transactions: [],
            }),
          }),
          apolloMockedResponse({
            query: V2TokenTransactionsDocument,
            variables: listVariables,
            result: createGqlTokenProtocolTransactionsResult({
              chain,
              address: listVariables.address,
              txField: 'v2Transactions',
              transactions: [],
            }),
          }),
        ],
      },
    )

    await flushMockedApolloMacrotasks()
    await waitForInAct(() => result.current.loading === false)
    expect(result.current.transactions.length).toBeGreaterThanOrEqual(1)

    await act(async () => {
      result.current.loadMore({})
      await flushMockedApolloMacrotasks()
    })

    await waitFor(() => expect(result.current.transactions.length).toBeGreaterThanOrEqual(2), {
      timeout: 10_000,
    })
  })
})
