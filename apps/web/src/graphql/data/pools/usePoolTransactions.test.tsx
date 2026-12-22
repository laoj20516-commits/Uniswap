import type { MockedResponse } from '@apollo/client/testing'
import { act, waitFor } from '@testing-library/react'
import { NATIVE_CHAIN_ID } from 'constants/tokens'
import { WRAPPED_NATIVE_CURRENCY } from 'uniswap/src/constants/tokens'
import { OrderDirection } from 'graphql/data/util'
import {
  DEFAULT_POOL_TX_SORT_STATE,
  PoolTableTransactionType,
  PoolTxSortField,
  usePoolTransactions,
} from 'graphql/data/pools/usePoolTransactions'
import { flushMockedApolloMacrotasks } from 'test-utils/apolloMockFlush'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import type { Token } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import {
  Chain,
  PoolTransactionSortableField,
  PoolTransactionType,
  ProtocolVersion,
  V2PairTransactionsDocument,
  V3PoolTransactionsDocument,
  V4PoolTransactionsDocument,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { toGraphQLChain } from 'uniswap/src/features/chains/utils'

const V3_POOL = '0xb4e16d0168e52d35cacd2c6185b44281ec28c9dc'
const V4_POOL_ID = `0x${'c3'.repeat(32)}` as const
const ADDR_T0 = '0x1111111111111111111111111111111111111111'
const ADDR_T1 = '0x2222222222222222222222222222222222222222'

function poolTxToken(chain: Chain, address: string, symbol: string) {
  return {
    __typename: 'Token' as const,
    id: `${chain}_${address}`,
    address,
    symbol,
    chain,
    decimals: 18,
    project: {
      __typename: 'TokenProject' as const,
      id: `proj_${address}`,
      name: symbol,
      logo: { __typename: 'Image' as const, id: `img_${address}`, url: 'https://example.com/l.png' },
    },
  }
}

function mkPoolTransaction(
  chain: Chain,
  overrides: {
    timestamp: number
    hash: string
    type: PoolTransactionType
    token0Quantity: string
    token1Quantity: string
    usd?: number
    token0?: ReturnType<typeof poolTxToken>
    token1?: ReturnType<typeof poolTxToken>
  },
) {
  return {
    __typename: 'PoolTransaction' as const,
    timestamp: overrides.timestamp,
    hash: overrides.hash,
    account: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    token0: overrides.token0 ?? poolTxToken(chain, ADDR_T0, 'T0'),
    token1: overrides.token1 ?? poolTxToken(chain, ADDR_T1, 'T1'),
    token0Quantity: overrides.token0Quantity,
    token1Quantity: overrides.token1Quantity,
    usdValue: { __typename: 'Amount' as const, value: overrides.usd ?? 1 },
    type: overrides.type,
  }
}

function v3ChainAndAddress(chain: Chain, address: string) {
  return (v: Record<string, unknown>) =>
    v?.chain === chain && String(v?.address ?? '').trim().toLowerCase() === address.trim().toLowerCase()
}

function isInitialTxPageVariables(v: Record<string, unknown>) {
  return v.cursor == null && (v.after == null || v.after === undefined)
}

function v3TxMock(
  chain: Chain,
  address: string,
  match: (v: Record<string, unknown>) => boolean,
  transactions: ReturnType<typeof mkPoolTransaction>[],
): MockedResponse {
  return {
    request: { query: V3PoolTransactionsDocument },
    variableMatcher: match,
    maxUsageCount: Number.MAX_SAFE_INTEGER,
    result: { data: { v3Pool: { __typename: 'V3Pool' as const, id: `${chain}_${address}`, transactions } } },
  }
}

function v4ChainAndPoolId(chain: Chain, poolId: string) {
  return (v: Record<string, unknown>) => v?.chain === chain && v?.poolId === poolId
}

function v4TxMock(
  _chain: Chain,
  poolId: string,
  match: (v: Record<string, unknown>) => boolean,
  transactions: ReturnType<typeof mkPoolTransaction>[],
): MockedResponse {
  return {
    request: { query: V4PoolTransactionsDocument },
    variableMatcher: match,
    maxUsageCount: Number.MAX_SAFE_INTEGER,
    result: { data: { v4Pool: { __typename: 'V4Pool' as const, id: poolId, transactions } } },
  }
}

function v2ChainAndAddress(chain: Chain, address: string) {
  return (v: Record<string, unknown>) =>
    v?.chain === chain && String(v?.address ?? '').trim().toLowerCase() === address.trim().toLowerCase()
}

function v2TxMock(
  chain: Chain,
  address: string,
  match: (v: Record<string, unknown>) => boolean,
  transactions: ReturnType<typeof mkPoolTransaction>[],
): MockedResponse {
  return {
    request: { query: V2PairTransactionsDocument },
    variableMatcher: match,
    maxUsageCount: Number.MAX_SAFE_INTEGER,
    result: { data: { v2Pair: { __typename: 'V2Pair' as const, id: `${chain}_${address}`, transactions } } },
  }
}

describe('usePoolTransactions', () => {
  const chain = toGraphQLChain(UniverseChainId.Mainnet)

  it('should skip GraphQL when skipPoolTransactionsQuery is true', async () => {
    const { result } = await renderHookAndFlush(
      () => usePoolTransactions(V3_POOL, UniverseChainId.Mainnet, undefined, undefined, ProtocolVersion.V3, 25, DEFAULT_POOL_TX_SORT_STATE, true),
      { apolloMocks: [] },
    )
    await flushMockedApolloMacrotasks()
    expect(result.current.loading).toBe(false)
    expect(result.current.transactions).toEqual([])
  })

  it('should map v3 pool transactions through the UI filter (GraphQL returns more types than shown)', async () => {
    const add = mkPoolTransaction(chain, {
      timestamp: 1_700_000_200,
      hash: '0xadd1',
      type: PoolTransactionType.Add,
      token0Quantity: '0',
      token1Quantity: '0',
      token0: poolTxToken(chain, ADDR_T0, 'T0'),
      token1: poolTxToken(chain, ADDR_T1, 'T1'),
    })
    const swap = mkPoolTransaction(chain, {
      timestamp: 1_700_000_100,
      hash: '0xswap1',
      type: PoolTransactionType.Swap,
      token0Quantity: '10',
      token1Quantity: '-5',
    })
    const { result } = await renderHookAndFlush(
      () =>
        usePoolTransactions(V3_POOL, UniverseChainId.Mainnet, [PoolTableTransactionType.ADD], undefined, ProtocolVersion.V3),
      {
        apolloMocks: [
          v3TxMock(chain, V3_POOL, (v) => v3ChainAndAddress(chain, V3_POOL)(v) && isInitialTxPageVariables(v), [add, swap]),
        ],
      },
    )
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.transactions).toHaveLength(1)
    expect(result.current.transactions[0]?.type).toBe(PoolTableTransactionType.ADD)
  })

  it('should call onComplete without fetchMore when the server returns no transactions (no last row)', async () => {
    const { result } = await renderHookAndFlush(
      () => usePoolTransactions(V3_POOL, UniverseChainId.Mainnet, undefined, undefined, ProtocolVersion.V3),
      {
        apolloMocks: [
          v3TxMock(chain, V3_POOL, (v) => v3ChainAndAddress(chain, V3_POOL)(v) && isInitialTxPageVariables(v), []),
        ],
      },
    )
    await waitFor(() => expect(result.current.loading).toBe(false))
    const onComplete = jest.fn()
    await act(async () => {
      result.current.loadMore({ onComplete })
      await flushMockedApolloMacrotasks()
    })
    expect(onComplete).toHaveBeenCalled()
  })

  it('should classify swap as sell when tokenIn matches the provided token0', async () => {
    const swap = mkPoolTransaction(chain, {
      timestamp: 1_700_000_300,
      hash: '0xswap2',
      type: PoolTransactionType.Swap,
      token0Quantity: '2',
      token1Quantity: '-1',
    })
    const token0 = { address: ADDR_T0 } as Token
    const { result } = await renderHookAndFlush(
      () => usePoolTransactions(V3_POOL, UniverseChainId.Mainnet, undefined, token0, ProtocolVersion.V3),
      {
        apolloMocks: [v3TxMock(chain, V3_POOL, (v) => v3ChainAndAddress(chain, V3_POOL)(v) && isInitialTxPageVariables(v), [swap])],
      },
    )
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.transactions[0]?.type).toBe(PoolTableTransactionType.SELL)
  })

  it('should merge fetchMore results for v3 when sort is timestamp desc (cursor pagination)', async () => {
    const ts1 = 1_700_000_500
    const ts2 = 1_700_000_400
    const tx1 = mkPoolTransaction(chain, {
      timestamp: ts1,
      hash: '0xh1',
      type: PoolTransactionType.Remove,
      token0Quantity: '1',
      token1Quantity: '2',
    })
    const tx2 = mkPoolTransaction(chain, {
      timestamp: ts2,
      hash: '0xh2',
      type: PoolTransactionType.Remove,
      token0Quantity: '3',
      token1Quantity: '4',
    })
    const { result } = await renderHookAndFlush(
      () => usePoolTransactions(V3_POOL, UniverseChainId.Mainnet, undefined, undefined, ProtocolVersion.V3, 25, DEFAULT_POOL_TX_SORT_STATE, false),
      {
        apolloMocks: [
          v3TxMock(chain, V3_POOL, (v) => v3ChainAndAddress(chain, V3_POOL)(v) && v.cursor === ts1, [tx2]),
          v3TxMock(chain, V3_POOL, (v) => v3ChainAndAddress(chain, V3_POOL)(v) && isInitialTxPageVariables(v), [tx1]),
        ],
      },
    )
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.transactions.map((t) => t.transaction)).toEqual(['0xh1'])

    await act(async () => {
      result.current.loadMore({})
      await flushMockedApolloMacrotasks()
    })
    await waitFor(() => expect(result.current.transactions).toHaveLength(2))
    expect(result.current.transactions.map((t) => t.transaction)).toEqual(['0xh1', '0xh2'])
  })

  it('should load v4 pool transactions when protocolVersion is V4', async () => {
    const tx = mkPoolTransaction(chain, {
      timestamp: 1_700_000_600,
      hash: '0xv4',
      type: PoolTransactionType.Add,
      token0Quantity: '0',
      token1Quantity: '0',
    })
    const { result } = await renderHookAndFlush(
      () => usePoolTransactions(V4_POOL_ID, UniverseChainId.Mainnet, undefined, undefined, ProtocolVersion.V4),
      {
        apolloMocks: [
          v4TxMock(chain, V4_POOL_ID, (v) => v4ChainAndPoolId(chain, V4_POOL_ID)(v) && isInitialTxPageVariables(v), [tx]),
        ],
      },
    )
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.transactions[0]?.transaction).toBe('0xv4')
  })

  it('should load v4 pool transactions when protocolVersion is undefined and route key is a v4-shaped pool id', async () => {
    const tx = mkPoolTransaction(chain, {
      timestamp: 1_700_000_601,
      hash: '0xv4u',
      type: PoolTransactionType.Add,
      token0Quantity: '0',
      token1Quantity: '0',
    })
    const { result } = await renderHookAndFlush(
      () => usePoolTransactions(V4_POOL_ID, UniverseChainId.Mainnet, undefined, undefined, undefined),
      {
        apolloMocks: [
          v4TxMock(chain, V4_POOL_ID, (v) => v4ChainAndPoolId(chain, V4_POOL_ID)(v) && isInitialTxPageVariables(v), [tx]),
        ],
      },
    )
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.transactions[0]?.transaction).toBe('0xv4u')
  })

  it('should not run v2/v3 address queries when protocolVersion is undefined and route looks like a v2/v3 pool address', async () => {
    const v3Matcher = (v: Record<string, unknown>) => v3ChainAndAddress(chain, V3_POOL)(v) && isInitialTxPageVariables(v)
    const { result } = await renderHookAndFlush(
      () => usePoolTransactions(V3_POOL, UniverseChainId.Mainnet, undefined, undefined, undefined),
      {
        apolloMocks: [
          {
            request: { query: V3PoolTransactionsDocument },
            variableMatcher: v3Matcher,
            error: new Error('v3 should not be requested before protocol is known'),
          },
        ],
      },
    )
    await flushMockedApolloMacrotasks()
    expect(result.current.loading).toBe(false)
    expect(result.current.transactions).toEqual([])
    expect(result.current.error).toBeUndefined()
  })

  it('should load v2 pair transactions when protocolVersion is V2 (including when chainId is omitted)', async () => {
    const tx = mkPoolTransaction(chain, {
      timestamp: 1_700_000_700,
      hash: '0xv2',
      type: PoolTransactionType.Add,
      token0Quantity: '0',
      token1Quantity: '0',
    })
    const { result } = await renderHookAndFlush(
      () => usePoolTransactions(V3_POOL, undefined, undefined, undefined, ProtocolVersion.V2),
      {
        apolloMocks: [v2TxMock(chain, V3_POOL, (v) => v2ChainAndAddress(chain, V3_POOL)(v) && isInitialTxPageVariables(v), [tx])],
      },
    )
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.transactions[0]?.transaction).toBe('0xv2')
  })

  it('should expose Apollo error when the active query fails', async () => {
    const { result } = await renderHookAndFlush(
      () => usePoolTransactions(V3_POOL, UniverseChainId.Mainnet, undefined, undefined, ProtocolVersion.V3),
      {
        apolloMocks: [
          {
            request: { query: V3PoolTransactionsDocument },
            variableMatcher: (v) => v3ChainAndAddress(chain, V3_POOL)(v) && isInitialTxPageVariables(v),
            error: new Error('pool tx failed'),
          },
        ],
      },
    )
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error).toBeDefined()
  })

  it('should use wrapped native address when token0 is NATIVE for swap classification', async () => {
    const weth = WRAPPED_NATIVE_CURRENCY[UniverseChainId.Mainnet].address
    const swap = mkPoolTransaction(chain, {
      timestamp: 1_700_000_800,
      hash: '0xnat',
      type: PoolTransactionType.Swap,
      token0Quantity: '5',
      token1Quantity: '-1',
      token0: poolTxToken(chain, weth, 'WETH'),
    })
    const token0 = { address: NATIVE_CHAIN_ID } as Token
    const { result } = await renderHookAndFlush(
      () => usePoolTransactions(V3_POOL, UniverseChainId.Mainnet, undefined, token0, ProtocolVersion.V3),
      {
        apolloMocks: [v3TxMock(chain, V3_POOL, (v) => v3ChainAndAddress(chain, V3_POOL)(v) && isInitialTxPageVariables(v), [swap])],
      },
    )
    await waitFor(() => expect(result.current.loading).toBe(false))
    // WETH on Mainnet — tokenIn (token0 from positive qty) compared to wrapped address
    expect(result.current.transactions[0]?.type).toBe(PoolTableTransactionType.SELL)
  })

  it('should request keyset after when sorting by USD value (not timestamp desc)', async () => {
    const ts1 = 1_700_001_000
    const tx1 = mkPoolTransaction(chain, {
      timestamp: ts1,
      hash: '0xusd1',
      type: PoolTransactionType.Swap,
      token0Quantity: '1',
      token1Quantity: '-1',
      usd: 42,
    })
    const afterPayload = JSON.stringify({
      o: PoolTxSortField.UsdValue,
      sv: 42,
      t: ts1,
      i: '0xusd1',
    })
    const afterKey =
      typeof btoa !== 'undefined'
        ? btoa(unescape(encodeURIComponent(afterPayload)))
            .replace(/\+/g, '-')
            .replace(/\//g, '_')
            .replace(/=+$/, '')
        : Buffer.from(afterPayload, 'utf-8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

    const tx2 = mkPoolTransaction(chain, {
      timestamp: 1_700_000_900,
      hash: '0xusd2',
      type: PoolTransactionType.Swap,
      token0Quantity: '2',
      token1Quantity: '-2',
      usd: 10,
    })

    const sortState = {
      sortBy: PoolTxSortField.UsdValue,
      sortDirection: OrderDirection.Desc,
    }

    const { result } = await renderHookAndFlush(
      () => usePoolTransactions(V3_POOL, UniverseChainId.Mainnet, undefined, undefined, ProtocolVersion.V3, 25, sortState, false),
      {
        apolloMocks: [
          v3TxMock(chain, V3_POOL, (v) => v3ChainAndAddress(chain, V3_POOL)(v) && v.after === afterKey, [tx2]),
          v3TxMock(
            chain,
            V3_POOL,
            (v) =>
              v3ChainAndAddress(chain, V3_POOL)(v) &&
              isInitialTxPageVariables(v) &&
              v.orderBy === PoolTransactionSortableField.UsdValue,
            [tx1],
          ),
        ],
      },
    )
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.transactions).toHaveLength(1)

    await act(async () => {
      result.current.loadMore({})
      await flushMockedApolloMacrotasks()
    })
    await waitFor(() => expect(result.current.transactions).toHaveLength(2))
  })
})
