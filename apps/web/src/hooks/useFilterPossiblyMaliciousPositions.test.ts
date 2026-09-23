jest.mock('uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports, jest/no-mocks-import
  require('uniswap/src/test/mocks/uniswapDataApiTypesAndHooks.minimal'),
)

jest.mock('graphql/data/apollo/client', () => {
  const query = jest.fn()
  return {
    apolloClient: {
      query,
      mutate: jest.fn(() => Promise.resolve({})),
      watchQuery: jest.fn(() => ({
        subscribe: jest.fn(() => ({ unsubscribe: jest.fn() })),
      })),
      clearStore: jest.fn(() => Promise.resolve()),
      resetStore: jest.fn(() => Promise.resolve()),
      refetchQueries: jest.fn(() => Promise.resolve([])),
      stop: jest.fn(),
      readQuery: jest.fn(),
      writeQuery: jest.fn(),
    },
    apolloLink: {},
    createApolloClient: jest.fn(),
    setApolloClient: jest.fn(),
  }
})

import { useWagmiChainId } from 'hooks/wagmiHooks'
import { mocked } from 'test-utils/mocked'

jest.mock('hooks/wagmiHooks', () => ({
  ...jest.requireActual('hooks/wagmiHooks'),
  useWagmiChainId: jest.fn(),
}))

import { BigNumber } from '@ethersproject/bignumber'
import { NetworkStatus } from '@apollo/client'
import { apolloClient } from 'graphql/data/apollo/client'
import { gqlTokenToCurrencyInfo } from 'graphql/data/types'
import { useFilterPossiblyMaliciousPositions } from 'hooks/useFilterPossiblyMaliciousPositions'
import { useTokenContractsConstant } from 'hooks/useTokenContractsConstant'
import { createMockApolloClientQueryResult } from 'test-utils/apolloQueryTestDoubles'
import { registerJestErc20SymbolReadFixture } from 'test-utils/jestErc20RpcReadFixtures'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import { PositionDetails } from 'types/position'
import {
  Chain,
  ProtectionResult,
  SafetyLevel,
  TokenStandard,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import type { TokenQuery } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { TokenList } from 'uniswap/src/features/dataApi/types'
import { toGraphQLChain } from 'uniswap/src/features/chains/utils'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { wireDefaultAppTestProviderGqlHooks } from 'uniswap/src/test/mocks/uniswapDataApiTypesAndHooks.minimal'
import { isSameAddress } from 'utilities/src/addresses'

const ADDR_OP_WETH = '0x4200000000000000000000000000000000000006'
const ADDR_OP_DAI = '0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1'
const ADDR_MAL0 = '0x75E5509029c85fE08e4934B1275c5575aA5538bE'
const ADDR_MAL1 = '0xB85C51F89788C1B3Bd4568f773e8FfB40cA587Bb'

const positions: PositionDetails[] = [
  {
    tokenId: BigNumber.from('0x02'),
    fee: 3000,
    feeGrowthInside0LastX128: BigNumber.from('0x168af578d503c230c7fabeef7c38'),
    feeGrowthInside1LastX128: BigNumber.from('0x9691f41769e1a6a196e8f5bcddf89c'),
    liquidity: BigNumber.from('0xa0deffe49ff1158e'),
    nonce: BigNumber.from('0x00'),
    operator: '0x0000000000000000000000000000000000000000',
    tickLower: -887220,
    tickUpper: 887220,
    token0: ADDR_OP_WETH,
    token1: ADDR_OP_DAI,
    tokensOwed0: BigNumber.from('0x00'),
    tokensOwed1: BigNumber.from('0x00'),
  },
  {
    tokenId: BigNumber.from('0x03'),
    fee: 3000,
    feeGrowthInside0LastX128: BigNumber.from('0x00'),
    feeGrowthInside1LastX128: BigNumber.from('0x00'),
    liquidity: BigNumber.from('0x0e422f1864e669076d'),
    nonce: BigNumber.from('0x00'),
    operator: '0x0000000000000000000000000000000000000000',
    tickLower: 72660,
    tickUpper: 80820,
    token0: ADDR_OP_WETH,
    token1: ADDR_OP_DAI,
    tokensOwed0: BigNumber.from('0x00'),
    tokensOwed1: BigNumber.from('0x00'),
  },
  {
    tokenId: BigNumber.from('0x047aa5'),
    fee: 3000,
    feeGrowthInside0LastX128: BigNumber.from('0x00'),
    feeGrowthInside1LastX128: BigNumber.from('0x00'),
    liquidity: BigNumber.from('0x8ac7230489e80001'),
    nonce: BigNumber.from('0x00'),
    operator: '0x0000000000000000000000000000000000000000',
    tickLower: -120,
    tickUpper: 120,
    token0: ADDR_MAL0,
    token1: ADDR_MAL1,
    tokensOwed0: BigNumber.from('0x00'),
    tokensOwed1: BigNumber.from('0x00'),
  },
]

/** Matches `useFilterPossiblyMaliciousPositions` → `toGraphQLChain(chainId ?? defaultChainId)` under Jest app providers (mainnet default). */
const GQL_CHAIN = toGraphQLChain(UniverseChainId.Mainnet)

function buildGqlToken(
  address: string,
  chain: Chain,
  opts: { symbol?: string; verified: boolean },
): NonNullable<TokenQuery['token']> {
  const projectId = `project_${address}`
  return {
    __typename: 'Token',
    id: `${chain}_${address}`,
    address,
    chain,
    decimals: 18,
    symbol: opts.symbol,
    name: 'Test',
    standard: TokenStandard.Erc20,
    project: {
      __typename: 'TokenProject',
      id: projectId,
      isSpam: false,
      name: 'Test Project',
      safetyLevel: opts.verified ? SafetyLevel.Verified : SafetyLevel.MediumWarning,
      spamCode: 0,
      logo: {
        __typename: 'Image',
        id: `logo_${address}`,
        url: 'https://example.com/logo.png',
      },
      tokens: [{ __typename: 'Token', chain, address }],
    },
    feeData: {
      __typename: 'FeeData',
      buyFeeBps: '0',
      sellFeeBps: '0',
    },
    protectionInfo: {
      __typename: 'ProtectionInfo',
      result: ProtectionResult.Benign,
      attackTypes: [],
      blockaidFees: {
        __typename: 'BlockaidFees',
        buy: 0,
        sell: 0,
        transfer: 0,
      },
    },
  }
}

function tokenFixtureKey(chain: string, address: string): string {
  return `${chain}:${address.toLowerCase()}`
}

const apolloTokenByFixtureKey = new Map<string, NonNullable<TokenQuery['token']>>()

function installFilterMaliciousPositionFixtures(): void {
  apolloTokenByFixtureKey.clear()
  const register = (address: string, token: NonNullable<TokenQuery['token']>) => {
    apolloTokenByFixtureKey.set(tokenFixtureKey(String(GQL_CHAIN), address), token)
  }
  register(ADDR_OP_WETH, buildGqlToken(ADDR_OP_WETH, GQL_CHAIN, { symbol: 'WETH', verified: true }))
  register(ADDR_OP_DAI, buildGqlToken(ADDR_OP_DAI, GQL_CHAIN, { symbol: 'DAI', verified: true }))
  register(ADDR_MAL0, buildGqlToken(ADDR_MAL0, GQL_CHAIN, { verified: false }))
  register(ADDR_MAL1, buildGqlToken(ADDR_MAL1, GQL_CHAIN, { verified: false }))

  mocked(apolloClient.query).mockImplementation(async (opts) => {
    const v = opts.variables as { chain?: string; address?: string | null } | undefined
    if (!v?.address) {
      return createMockApolloClientQueryResult<TokenQuery>(
        { __typename: 'Query', token: undefined },
        NetworkStatus.ready,
      )
    }
    const key = tokenFixtureKey(String(v.chain ?? GQL_CHAIN), v.address)
    const token = apolloTokenByFixtureKey.get(key)
    return createMockApolloClientQueryResult<TokenQuery>(
      { __typename: 'Query', token },
      NetworkStatus.ready,
    )
  })

  const erc20SymbolRows: Array<{ address: string; symbol: string }> = [
    { address: ADDR_OP_WETH, symbol: 'WETH' },
    { address: ADDR_OP_DAI, symbol: 'DAI' },
    { address: ADDR_MAL0, symbol: 'Uniswap-LP.org' },
    { address: ADDR_MAL1, symbol: 'phish.org' },
  ]
  const chainIds = [
    UniverseChainId.Mainnet,
    UniverseChainId.Optimism,
    UniverseChainId.ArbitrumOne,
    UniverseChainId.Base,
    UniverseChainId.Polygon,
  ] as const
  for (const cid of chainIds) {
    for (const row of erc20SymbolRows) {
      registerJestErc20SymbolReadFixture(cid, row.address, row.symbol)
    }
  }
}

describe('useFilterPossiblyMaliciousPositions', () => {
  beforeEach(() => {
    mocked(useWagmiChainId).mockReturnValue(UniverseChainId.Mainnet)
    mocked(apolloClient.query).mockReset()
    apolloTokenByFixtureKey.clear()
    wireDefaultAppTestProviderGqlHooks()
  })

  it('sanity: gql fixture maps non-verified tokens off the default list', () => {
    const info = gqlTokenToCurrencyInfo(
      buildGqlToken(ADDR_MAL0, Chain.Optimism, { verified: false }),
    )
    expect(info?.safetyInfo?.tokenList).toBe(TokenList.NonDefault)
  })

  it('filters out unsafe positions', async () => {
    installFilterMaliciousPositionFixtures()

    const { result: symProbe } = await renderHookAndFlush(() =>
      useTokenContractsConstant([ADDR_MAL0], 'symbol'),
    )
    expect(symProbe.current?.[0]?.result).toBe('Uniswap-LP.org')

    const { result } = await renderHookAndFlush(() => useFilterPossiblyMaliciousPositions(positions))

    expect(result.current).toHaveLength(2)
    expect(result.current.some((position) => isSameAddress(position.token1, ADDR_MAL1))).toBe(false)
  })
})
