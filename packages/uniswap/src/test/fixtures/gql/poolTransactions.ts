import type { PoolTxFragment } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import {
  Chain,
  PoolTransactionType,
  ProtocolVersion,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

/** Default pair addresses for pool / explore transaction fixtures. */
export const POOL_TX_FIXTURE_TOKEN0 = '0x1111111111111111111111111111111111111111'
export const POOL_TX_FIXTURE_TOKEN1 = '0x2222222222222222222222222222222222222222'

const DEFAULT_ACCOUNT = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'

/**
 * Token row shaped like `TransactionToken` (`web/transactions.graphql`), used by `PoolTx` and token transaction queries.
 */
export function createGqlPoolTransactionToken(
  chain: Chain,
  address: string,
  symbol: string,
): NonNullable<PoolTxFragment['token0']> {
  return {
    __typename: 'Token',
    id: `${chain}_${address}`,
    address,
    symbol,
    chain,
    decimals: 18,
    project: {
      __typename: 'TokenProject',
      id: `proj_${address}`,
      name: symbol,
      tokens: [
        {
          __typename: 'Token',
          id: `${chain}_${address}`,
          address,
          symbol,
          chain,
        },
      ],
      logo: {
        __typename: 'Image',
        id: `img_${address}`,
        url: 'https://example.com/token.png',
      },
    },
  }
}

/**
 * Pool row shaped like `PoolTransactionToken` (`web/poolTransactions.graphql`) for pool-detail transaction tables.
 */
export function createGqlPoolLevelTransactionToken(
  chain: Chain,
  address: string,
  symbol: string,
): NonNullable<PoolTxFragment['token0']> {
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
      tokens: [
        {
          __typename: 'Token' as const,
          id: `${chain}_${address}`,
          address,
          symbol,
          chain,
        },
      ],
      logo: {
        __typename: 'Image' as const,
        id: `img_${address}`,
        url: 'https://example.com/token.png',
      },
    },
  }
}

export type CreateGqlPoolTxParams = {
  chain: Chain
  protocolVersion: ProtocolVersion
  timestamp: number
  hash: string
  type?: PoolTransactionType
  account?: string
  token0Quantity?: string
  token1Quantity?: string
  usdValue?: number
  token0?: NonNullable<PoolTxFragment['token0']>
  token1?: NonNullable<PoolTxFragment['token1']>
}

/** `PoolTx` fragment — explore recent txs, token txs, and multi-protocol hooks. */
export function createGqlPoolTx(params: CreateGqlPoolTxParams): PoolTxFragment {
  const {
    chain,
    protocolVersion,
    timestamp,
    hash,
    type = PoolTransactionType.Swap,
    account = DEFAULT_ACCOUNT,
    token0Quantity = '1',
    token1Quantity = '1',
    usdValue = 1,
    token0 = createGqlPoolTransactionToken(chain, POOL_TX_FIXTURE_TOKEN0, 'T0'),
    token1 = createGqlPoolTransactionToken(chain, POOL_TX_FIXTURE_TOKEN1, 'T1'),
  } = params

  return {
    __typename: 'PoolTransaction',
    id: `${chain}_${hash}`,
    chain,
    protocolVersion,
    timestamp,
    hash,
    account,
    type,
    token0,
    token1,
    token0Quantity,
    token1Quantity,
    usdValue: {
      __typename: 'Amount',
      id: `${hash}_usd`,
      value: usdValue,
    },
  }
}

export type CreateGqlPoolLevelTransactionParams = {
  protocolVersion?: ProtocolVersion
  timestamp: number
  hash: string
  type: PoolTransactionType
  token0Quantity: string
  token1Quantity: string
  usd?: number
  token0?: NonNullable<PoolTxFragment['token0']>
  token1?: NonNullable<PoolTxFragment['token1']>
}

/** Pool-detail queries use the same `PoolTx` fragment as explore / token transaction lists. */
export function createGqlPoolLevelTransaction(
  chain: Chain,
  overrides: CreateGqlPoolLevelTransactionParams,
): PoolTxFragment {
  const { protocolVersion = ProtocolVersion.V3, usd, ...rest } = overrides
  return createGqlPoolTx({
    chain,
    protocolVersion,
    usdValue: usd,
    ...rest,
  })
}

export function createGqlTransactionTokenShell(params: {
  chain: Chain
  address: string
  symbol?: string
  decimals?: number
}): NonNullable<PoolTxFragment['token0']> {
  const { chain, address, symbol = 'USDC', decimals = 6 } = params
  return {
    __typename: 'Token' as const,
    id: `${chain}_${address}`,
    address,
    symbol,
    chain,
    decimals,
    project: {
      __typename: 'TokenProject' as const,
      id: `proj_${address}`,
      name: symbol,
      tokens: [
        {
          __typename: 'Token' as const,
          id: `${chain}_${address}`,
          address,
          symbol,
          chain,
        },
      ],
      logo: {
        __typename: 'Image' as const,
        id: `img_${address}`,
        url: '',
      },
    },
  }
}

export function createGqlTokenProtocolTransactionsResult(params: {
  chain: Chain
  address: string
  txField: 'v2Transactions' | 'v3Transactions' | 'v4Transactions'
  transactions: PoolTxFragment[]
}): { data: { token: Record<string, unknown> } } {
  const normalizedAddress = params.address.toLowerCase()
  return {
    data: {
      token: {
        ...createGqlTransactionTokenShell({
          chain: params.chain,
          address: normalizedAddress,
        }),
        [params.txField]: params.transactions,
      },
    },
  }
}

/** Variables for `V2Transactions` / `V3Transactions` / `V4Transactions` (explore). */
export function exploreProtocolTransactionsVariables(
  chain: Chain,
  first: number,
  options?: { orderBy?: unknown; asc?: boolean; cursor?: number },
): Record<string, unknown> {
  return {
    chain,
    first,
    orderBy: options?.orderBy ?? undefined,
    asc: options?.asc ?? undefined,
    ...(options?.cursor !== undefined ? { cursor: options.cursor } : {}),
  }
}

export function matchesExploreProtocolTransactionsVariables(
  chain: Chain,
  first: number,
  options?: { orderBy?: unknown; asc?: boolean; cursor?: number },
): (variables: Record<string, unknown>) => boolean {
  return (variables) => {
    if (variables.chain !== chain || variables.first !== first) {
      return false
    }
    const expectedCursor = options?.cursor
    if (expectedCursor !== undefined) {
      if (variables.cursor !== expectedCursor) {
        return false
      }
    } else if (variables.cursor !== undefined) {
      return false
    }
    const orderBy = options?.orderBy ?? undefined
    const asc = options?.asc ?? undefined
    return variables.orderBy === orderBy && variables.asc === asc
  }
}
