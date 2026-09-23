import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { Chain } from '../../types/chain.js'
import type {
  LocalPortfolioDataSource,
  PortfolioTokenBalance,
} from '../../types/dataSource.types.js'
import {
  Currency as CurrencyEnum,
  GraphQLTypename,
  HistoryDuration as HistoryDurationEnum,
  TokenStandard,
} from '../../types/graphql.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import type { GraphQLContext } from '../server.js'
import { createTestGraphQLContext } from '../test-utils/graphqlResolverTestHelpers.js'
import {
  PortfolioResolvers,
  TokenBalanceResolvers,
  type TokenBalanceParent,
  type TokenBalanceTokenResolverParent,
} from './PortfolioResolver.js'

/**
 * Portfolio 字段 resolver 的运行时 parent：codegen 的 `ResolversParentTypes['Portfolio']` 加上
 * `QueryResolver.portfolios` 在结果里挂的 `portfolioData`（及 `chain` / `chainId` 便利字段）。
 * 与生产代码中 `(parent as … & { portfolioData: LocalPortfolioDataSource })` 的用法一致。
 */
export type PortfolioResolverParent = ResolversParentTypes['Portfolio'] & {
  portfolioData: LocalPortfolioDataSource & { tokenBalances?: PortfolioTokenBalance[] }
  chain?: Chain | string
  chainId?: number
}

/** 与 {@link TokenBalanceTokenResolverParent} 同义，便于测试文件内称呼 */
export type TokenBalanceResolverParent = TokenBalanceTokenResolverParent

type PortfolioParentInput = {
  portfolioData: LocalPortfolioDataSource & { tokenBalances?: PortfolioTokenBalance[] }
  chain?: Chain | string
  chainId?: number
} & Partial<Pick<ResolversParentTypes['Portfolio'], 'id' | 'ownerAddress'>>

function minimalGraphQLContext(): GraphQLContext {
  return createTestGraphQLContext({ requestId: 'portfolio-resolver-test' })
}

function portfolioParent(input: PortfolioParentInput): PortfolioResolverParent {
  const pd = input.portfolioData
  const id = (input.id ??
    pd.id ??
    `portfolio_${pd.ownerAddress ?? 'unknown'}`) as ResolversParentTypes['Portfolio']['id']
  const ownerAddress = (input.ownerAddress ??
    pd.ownerAddress ??
    '') as ResolversParentTypes['Portfolio']['ownerAddress']
  return {
    __typename: 'Portfolio',
    id,
    ownerAddress,
    portfolioData: pd,
    ...(input.chain !== undefined ? { chain: input.chain } : {}),
    ...(input.chainId !== undefined ? { chainId: input.chainId } : {}),
  }
}

/** codegen 的 Portfolio 字段 parent 未包含 `portfolioData`；与生产 resolver 内部断言一致 */
type PortfolioFieldParent<F extends keyof typeof PortfolioResolvers.Portfolio> = Parameters<
  (typeof PortfolioResolvers.Portfolio)[F]
>[0]

function asPortfolioFieldParent<F extends keyof typeof PortfolioResolvers.Portfolio>(
  _field: F,
  parent: PortfolioResolverParent,
): PortfolioFieldParent<F> {
  return parent as PortfolioFieldParent<F>
}

describe('PortfolioResolvers.Portfolio', () => {
  const ctx = minimalGraphQLContext()

  it('id should return portfolioData.id when present', () => {
    const parent = portfolioParent({
      portfolioData: { id: 'portfolio_owner1', ownerAddress: '0x1' },
    })
    const id = PortfolioResolvers.Portfolio.id(parent, {}, ctx, undefined)
    expect(id).toBe('portfolio_owner1')
  })

  it('id should synthesize portfolio_${timestamp} when portfolioData.id is missing', () => {
    // 运行时本地数据可能缺 id；接口上 LocalPortfolioDataSource 要求 id，此处用断言模拟该边界。
    // Do not use portfolioParent() here — it pre-fills parent.id from ownerAddress, which would
    // bypass the resolver's timestamp fallback we are testing.
    const parent = {
      __typename: 'Portfolio',
      ownerAddress: '0x1',
      portfolioData: { ownerAddress: '0x1' } as LocalPortfolioDataSource,
    } as PortfolioResolverParent
    const id = PortfolioResolvers.Portfolio.id(parent, {}, ctx, undefined) as string
    expect(id).toMatch(/^portfolio_\d+$/)
  })

  it('ownerAddress should return portfolioData.ownerAddress or empty string', () => {
    expect(
      PortfolioResolvers.Portfolio.ownerAddress(
        portfolioParent({ portfolioData: { id: 'p_o', ownerAddress: '0xAbC' } }),
        {},
        ctx,
        undefined,
      ),
    ).toBe('0xAbC')
    expect(
      PortfolioResolvers.Portfolio.ownerAddress(
        portfolioParent({ portfolioData: { id: 'p_empty', ownerAddress: '' } }),
        {},
        ctx,
        undefined,
      ),
    ).toBe('')
  })

  it('tokensTotalDenominatedValue should sum denominatedValue from tokenBalances', async () => {
    const tokenBalances: PortfolioTokenBalance[] = [
      {
        id: 'tb1',
        token: { id: '1:0x1', chain: Chain.Ethereum, address: '0x1' },
        quantity: '1',
        denominatedValue: { id: 'a1', value: 10, currency: CurrencyEnum.Usd },
      },
      {
        id: 'tb2',
        token: { id: '1:0x2', chain: Chain.Ethereum, address: '0x2' },
        quantity: '2',
        denominatedValue: { id: 'a2', value: 20.5, currency: CurrencyEnum.Usd },
      },
    ]
    const parent = portfolioParent({
      portfolioData: {
        id: 'p1',
        ownerAddress: '0xowner',
        tokenBalances,
        totalValueUSD: { id: 'tv', value: 0, currency: CurrencyEnum.Usd },
      },
    })
    const amount = await PortfolioResolvers.Portfolio.tokensTotalDenominatedValue(
      asPortfolioFieldParent('tokensTotalDenominatedValue', parent),
      {},
      ctx,
      undefined,
    )
    expect(amount).not.toBeNull()
    expect(amount?.value).toBe(30.5)
    expect(amount?.currency).toBe(CurrencyEnum.Usd)
    expect(amount?.__typename).toBe(GraphQLTypename.Amount)
  })

  it('tokensTotalDenominatedValue should return Amount value 0 when no positive totals', async () => {
    const parent = portfolioParent({
      portfolioData: {
        id: 'p_empty',
        ownerAddress: '0xowner',
        tokenBalances: [],
      },
    })
    const amount = await PortfolioResolvers.Portfolio.tokensTotalDenominatedValue(
      asPortfolioFieldParent('tokensTotalDenominatedValue', parent),
      {},
      ctx,
      undefined,
    )
    expect(amount).not.toBeNull()
    expect(amount?.value).toBe(0)
    expect(amount?.currency).toBe(CurrencyEnum.Usd)
  })

  it('tokenBalances should map rows and attach portfolioData and __typename', async () => {
    const tokenBalances: PortfolioTokenBalance[] = [
      {
        id: 'tb_usdc',
        token: {
          id: '1:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          chain: Chain.Ethereum,
          address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
          standard: TokenStandard.Erc20,
        },
        quantity: '100',
        denominatedValue: { id: 'dv', value: 100, currency: CurrencyEnum.Usd },
        isHidden: false,
      },
    ]
    const portfolioData = {
      id: 'p_map',
      ownerAddress: '0xowner',
      tokenBalances,
    }
    const parent = portfolioParent({ portfolioData })
    const rows = await PortfolioResolvers.Portfolio.tokenBalances(
      asPortfolioFieldParent('tokenBalances', parent),
      {},
      ctx,
      undefined,
    )
    expect(rows).toHaveLength(1)
    const row = rows[0] as {
      id: string
      __typename: string
      portfolioData: typeof portfolioData
      ownerAddress?: string
    }
    expect(row.id).toBe('tb_usdc')
    expect(row.__typename).toBe(GraphQLTypename.TokenBalance)
    expect(row.portfolioData).toBe(portfolioData)
    expect(row.ownerAddress).toBe('0xowner')
  })

  it('tokenBalances should normalize ERC20 row that is native by all-zero address to NATIVE schema address', async () => {
    const tokenBalances: PortfolioTokenBalance[] = [
      {
        id: 'tb_native_mislabeled',
        token: {
          id: '1:0x0000000000000000000000000000000000000000',
          chain: Chain.Ethereum,
          address: undefined,
          standard: TokenStandard.Erc20,
        },
        quantity: '1',
        denominatedValue: { id: 'dv', value: 1, currency: CurrencyEnum.Usd },
      },
    ]
    const portfolioData = { id: 'p_norm', ownerAddress: '0xowner', tokenBalances }
    const parent = portfolioParent({ portfolioData })
    const rows = await PortfolioResolvers.Portfolio.tokenBalances(
      asPortfolioFieldParent('tokenBalances', parent),
      {},
      ctx,
      undefined,
    )
    expect(rows).toHaveLength(1)
    const token = (rows[0] as { token: { standard: string; address: string } }).token
    expect(token.standard).toBe(TokenStandard.Native)
    expect(token.address).toBe(TokenStandard.Native)
  })

  it('tokenBalances should skip eth_getBalance when local empty portfolio is authoritative', async () => {
    // Local JSON empty row: no synthesis flag → Data API empty, no RPC fan-out.
    const parent = portfolioParent({
      portfolioData: {
        id: 'p_local_empty',
        ownerAddress: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
        chainId: 1,
        tokenBalances: [],
      },
    })
    const rows = await PortfolioResolvers.Portfolio.tokenBalances(
      asPortfolioFieldParent('tokenBalances', parent),
      {},
      ctx,
      undefined,
    )
    expect(rows).toEqual([])
  })

  it('tokenBalances should skip remote eth_getBalance in exclusive Anvil mode', async () => {
    const prevFork = process.env.REACT_APP_LOCAL_ANVIL_FORK
    const prevExclusive = process.env.RPC_LOCAL_NODE_EXCLUSIVE
    const prevLocal = process.env.RPC_LOCAL_NODE_URL
    const prevAnvil8453 = process.env.REACT_APP_LOCAL_ANVIL_RPC_8453
    process.env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    process.env.RPC_LOCAL_NODE_EXCLUSIVE = '1'
    process.env.RPC_LOCAL_NODE_URL = 'http://127.0.0.1:8545'
    process.env.REACT_APP_LOCAL_ANVIL_RPC_8453 = ''
    try {
      const parent = portfolioParent({
        portfolioData: {
          id: 'p_base_remote',
          ownerAddress: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
          chainId: 8453,
          chain: Chain.Base,
          tokenBalances: [],
          allowOnChainNativeBalanceFallback: true,
        },
      })
      const started = Date.now()
      const rows = await PortfolioResolvers.Portfolio.tokenBalances(
        asPortfolioFieldParent('tokenBalances', parent),
        {},
        ctx,
        undefined,
      )
      expect(rows).toEqual([])
      expect(Date.now() - started).toBeLessThan(1_000)
    } finally {
      if (prevFork === undefined) {
        delete process.env.REACT_APP_LOCAL_ANVIL_FORK
      } else {
        process.env.REACT_APP_LOCAL_ANVIL_FORK = prevFork
      }
      if (prevExclusive === undefined) {
        delete process.env.RPC_LOCAL_NODE_EXCLUSIVE
      } else {
        process.env.RPC_LOCAL_NODE_EXCLUSIVE = prevExclusive
      }
      if (prevLocal === undefined) {
        delete process.env.RPC_LOCAL_NODE_URL
      } else {
        process.env.RPC_LOCAL_NODE_URL = prevLocal
      }
      if (prevAnvil8453 === undefined) {
        delete process.env.REACT_APP_LOCAL_ANVIL_RPC_8453
      } else {
        process.env.REACT_APP_LOCAL_ANVIL_RPC_8453 = prevAnvil8453
      }
    }
  })

  it('tokenBalances should drop non-native rows without resolvable contract address', async () => {
    const tokenBalances: PortfolioTokenBalance[] = [
      {
        id: 'tb_bad',
        token: {
          id: 'opaque-no-colon',
          chain: Chain.Ethereum,
          address: undefined,
          standard: TokenStandard.Erc20,
        },
        quantity: '1',
        denominatedValue: { id: 'dv', value: 1, currency: CurrencyEnum.Usd },
      },
    ]
    const parent = portfolioParent({
      portfolioData: { id: 'p_drop', ownerAddress: '0xowner', tokenBalances },
    })
    const rows = await PortfolioResolvers.Portfolio.tokenBalances(
      asPortfolioFieldParent('tokenBalances', parent),
      {},
      ctx,
      undefined,
    )
    expect(rows).toHaveLength(0)
  })

  it('assetActivities should return empty array when ownerAddress is missing', async () => {
    const parent = portfolioParent({
      portfolioData: {
        id: 'p_no_owner',
        ownerAddress: '',
        tokenBalances: [],
      },
    })
    const result = await PortfolioResolvers.Portfolio.assetActivities(
      asPortfolioFieldParent('assetActivities', parent),
      { page: 1, pageSize: 10, includeOffChain: false },
      ctx,
      undefined,
    )
    expect(result).toEqual([])
  })

  it('assetActivitiesConnection should return empty connection when ownerAddress is missing', async () => {
    const parent = portfolioParent({
      portfolioData: { id: 'p_conn', ownerAddress: '', tokenBalances: [] },
    })
    const conn = await PortfolioResolvers.Portfolio.assetActivitiesConnection(
      asPortfolioFieldParent('assetActivitiesConnection', parent),
      { first: 10, includeOffChain: false },
      ctx,
      undefined,
    )
    expect(conn.edges).toEqual([])
    expect(conn.pageInfo.hasNextPage).toBe(false)
    expect(conn.pageInfo.hasPreviousPage).toBe(false)
  })

  it('nftBalances should return empty connection when ownerAddress is missing', async () => {
    const parent = portfolioParent({
      portfolioData: { id: 'p_nft', ownerAddress: '', tokenBalances: [] },
    })
    const conn = await PortfolioResolvers.Portfolio.nftBalances(
      asPortfolioFieldParent('nftBalances', parent),
      {},
      ctx,
      undefined,
    )
    expect(conn.edges).toEqual([])
  })
})

describe('TokenBalanceResolvers.TokenBalance', () => {
  const ctx = minimalGraphQLContext()
  const portfolioData: LocalPortfolioDataSource & { tokenBalances: PortfolioTokenBalance[] } = {
    id: 'p_tb',
    ownerAddress: '0xowner',
    tokenBalances: [],
  }

  it('blockNumber and blockTimestamp should pass through from parent', () => {
    const parent: ResolversParentTypes['TokenBalance'] = {
      __typename: 'TokenBalance',
      id: 'tb',
      ownerAddress: '0x1',
      blockNumber: 12_345,
      blockTimestamp: 1_700_000_000,
    }
    expect(TokenBalanceResolvers.TokenBalance.blockNumber(parent, {}, ctx, undefined)).toBe(12_345)
    expect(TokenBalanceResolvers.TokenBalance.blockTimestamp(parent, {}, ctx, undefined)).toBe(
      1_700_000_000,
    )
  })

  it('blockNumber should return undefined when parent has null blockNumber', () => {
    const parent: TokenBalanceParent = {
      __typename: 'TokenBalance',
      id: 'tb',
      ownerAddress: '0x1',
      blockNumber: null,
    }
    expect(
      TokenBalanceResolvers.TokenBalance.blockNumber(parent, {}, ctx, undefined),
    ).toBeUndefined()
  })

  it('token should return parent.token when token.id is present', async () => {
    const token: ResolversParentTypes['Token'] = {
      __typename: 'Token',
      id: '1:0xaa',
      chain: Chain.Ethereum,
      address: '0xaa',
    }
    const parent: TokenBalanceResolverParent = {
      __typename: 'TokenBalance',
      id: 'tb1',
      ownerAddress: '0x1',
      token,
      portfolioData,
    }
    const resolved = await TokenBalanceResolvers.TokenBalance.token(parent, {}, ctx, undefined)
    expect(resolved).toBe(token)
  })

  it('token should return undefined when token is missing or has no id', async () => {
    const missingTokenParent: TokenBalanceResolverParent = {
      __typename: 'TokenBalance',
      id: 'tb',
      ownerAddress: '0x1',
      token: undefined,
      portfolioData,
    }
    expect(
      await TokenBalanceResolvers.TokenBalance.token(missingTokenParent, {}, ctx, undefined),
    ).toBeUndefined()

    const tokenNoIdParent: TokenBalanceResolverParent = {
      __typename: 'TokenBalance',
      id: 'tb',
      ownerAddress: '0x1',
      token: { __typename: 'Token', chain: Chain.Ethereum } as ResolversParentTypes['Token'],
      portfolioData,
    }
    expect(
      await TokenBalanceResolvers.TokenBalance.token(tokenNoIdParent, {}, ctx, undefined),
    ).toBeUndefined()
  })
})

describe('PortfolioResolvers.Portfolio.tokensTotalDenominatedValueChange', () => {
  const ctx = minimalGraphQLContext()

  beforeEach(() => {
    jest.restoreAllMocks()
  })

  it('should return null when market data cannot produce historical value', async () => {
    const tokenMarket = await import('../services/tokenMarketService.js')
    jest.spyOn(tokenMarket, 'getTokenMarketData').mockResolvedValue(null as never)

    const tokenBalances: PortfolioTokenBalance[] = [
      {
        id: 'tb1',
        token: {
          id: '1:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          chain: Chain.Ethereum,
          address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        },
        quantity: '1',
        denominatedValue: { id: 'dv', value: 100, currency: CurrencyEnum.Usd },
      },
    ]
    const parent = portfolioParent({
      portfolioData: {
        id: 'p_change',
        ownerAddress: '0xowner',
        tokenBalances,
      },
    })

    const change = await PortfolioResolvers.Portfolio.tokensTotalDenominatedValueChange(
      asPortfolioFieldParent('tokensTotalDenominatedValueChange', parent),
      { duration: HistoryDurationEnum.Day },
      ctx,
      undefined,
    )
    expect(change).toBeNull()
  })
})
