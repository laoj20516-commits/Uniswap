/**
 * Typed doubles for composite `usePoolData` (Pool Details page).
 *
 * @module test-utils/poolDataTestDoubles
 */
import type { PoolData } from 'graphql/data/pools/usePoolData'
import type { usePoolData } from 'graphql/data/pools/usePoolData'
import {
  Chain,
  ProtocolVersion,
  Token,
  TokenStandard,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

export type UsePoolDataResult = ReturnType<typeof usePoolData>

export const USDC_WETH_POOL_ADDRESS = '0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640'

export function createMockPoolTokenUsdc(): Token {
  return {
    __typename: 'Token',
    id: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
    address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
    symbol: 'USDC',
    name: 'USD Coin',
    chain: Chain.Ethereum,
    decimals: 6,
    standard: TokenStandard.Erc20,
    project: {
      __typename: 'TokenProject',
      id: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      tokens: [],
      logo: {
        __typename: 'Image',
        id: 'usdc-logo',
        url: 'https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48/logo.png',
      },
    },
  }
}

export function createMockPoolTokenWeth(): Token {
  return {
    __typename: 'Token',
    id: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
    address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
    symbol: 'WETH',
    name: 'Wrapped Ether',
    chain: Chain.Ethereum,
    decimals: 18,
    standard: TokenStandard.Erc20,
    project: {
      __typename: 'TokenProject',
      id: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
      tokens: [],
      logo: {
        __typename: 'Image',
        id: 'weth-logo',
        url: 'https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2/logo.png',
      },
    },
  }
}

/** Full-field USDC/WETH mainnet pool payload matching production `PoolData`. */
export function createMockUsdcWethPoolData(overrides: Partial<PoolData> = {}): PoolData {
  return {
    feeTier: 500,
    protocolVersion: ProtocolVersion.V3,
    token0: createMockPoolTokenUsdc(),
    token1: createMockPoolTokenWeth(),
    token0Price: 1605.481,
    token1Price: 0.000622,
    txCount: 5456494,
    idOrAddress: USDC_WETH_POOL_ADDRESS,
    volumeUSD24HChange: -17.753809465717136,
    volumeUSD24H: 194273059.265625,
    tvlUSD: 223166198.4690675,
    tvlUSDChange: -0.3657085465786977,
    tvlToken0: 90930713.7356909,
    tvlToken1: 82526.48678530742,
    ...overrides,
  }
}

export function createMockPoolDataResult(options: {
  data?: PoolData
  loading?: boolean
  error?: boolean
} = {}): UsePoolDataResult {
  return {
    data: options.data,
    loading: options.loading ?? false,
    error: options.error ?? false,
  }
}

export function createMockPoolDataSuccess(data: PoolData = createMockUsdcWethPoolData()): UsePoolDataResult {
  return createMockPoolDataResult({ data, loading: false, error: false })
}

export function createMockPoolDataLoading(): UsePoolDataResult {
  return createMockPoolDataResult({ data: undefined, loading: true, error: false })
}

export function createMockPoolDataEmpty(): UsePoolDataResult {
  return createMockPoolDataResult({ data: undefined, loading: false, error: false })
}

export function createMockPoolDataError(): UsePoolDataResult {
  return createMockPoolDataResult({ data: undefined, loading: false, error: true })
}
