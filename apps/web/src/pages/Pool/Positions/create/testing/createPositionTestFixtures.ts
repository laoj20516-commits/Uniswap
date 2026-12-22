import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { PositionField } from 'types/position'
import { DAI, USDC, WETH } from 'uniswap/src/test/fixtures'
import {
  getListPoolsPairSummaries,
  listPoolsTokenSummaryToCurrencyInfo,
  parseListPoolsWireResponse,
} from 'uniswap/src/data/rest/listPoolsTokenSummary'
import {
  DEFAULT_POSITION_STATE,
  type CreateV4PositionInfo,
  type PositionState,
} from 'pages/Pool/Positions/create/types'

/**
 * Default V4 pair for hook / continue flows: does not include wrapped native (WETH),
 * so `getWrappedNativeWarning` stays unset and AddHook + Continue behave as in production happy path.
 */
export const V4_CREATE_POOL_CURRENCIES = [USDC, DAI] as const

/** Pair that triggers production wrapped-native blocking (WETH on mainnet). */
export const V4_WRAPPED_NATIVE_CURRENCIES = [WETH, DAI] as const

export const V4_CREATE_POOL_CHAIN_ID = USDC.chainId

export function createV4CreatePoolPositionState(
  overrides: Partial<PositionState> = {},
): PositionState {
  return {
    ...DEFAULT_POSITION_STATE,
    protocolVersion: ProtocolVersion.V4,
    currencyInputs: {
      [PositionField.TOKEN0]: V4_CREATE_POOL_CURRENCIES[0],
      [PositionField.TOKEN1]: V4_CREATE_POOL_CURRENCIES[1],
    },
    ...overrides,
  }
}

export function createV4CreatePoolDerivedInfo(
  overrides: Partial<CreateV4PositionInfo> = {},
): CreateV4PositionInfo {
  return {
    protocolVersion: ProtocolVersion.V4,
    currencies: [...V4_CREATE_POOL_CURRENCIES],
    creatingPoolOrPair: true,
    isPoolOutOfSync: false,
    refetchPoolData: jest.fn(),
    ...overrides,
  }
}

/** ListPools JSON wire with token0Summary feeData (REST path; no GraphQL). */
export const LIST_POOLS_FOT_WIRE = {
  pools: [],
  nextPageToken: '',
  token0Summary: {
    chainId: V4_CREATE_POOL_CHAIN_ID,
    address: USDC.address.toLowerCase(),
    symbol: USDC.symbol,
    name: USDC.name,
    decimals: USDC.decimals,
    feeData: { buyFeeBps: '100', sellFeeBps: '0' },
  },
  token1Summary: {
    chainId: V4_CREATE_POOL_CHAIN_ID,
    address: DAI.address.toLowerCase(),
    symbol: DAI.symbol,
    name: DAI.name,
    decimals: DAI.decimals,
  },
} as const

/** Derived info as if useGetPoolsByTokens parsed ListPools with FoT on token0. */
export function createV4CreatePoolDerivedInfoFromListPoolsWire(
  wire: Record<string, unknown> = LIST_POOLS_FOT_WIRE,
  overrides: Partial<CreateV4PositionInfo> = {},
): CreateV4PositionInfo {
  const response = parseListPoolsWireResponse(wire)
  const summaries = getListPoolsPairSummaries(response)
  return createV4CreatePoolDerivedInfo({
    token0RestCurrencyInfo: listPoolsTokenSummaryToCurrencyInfo(summaries?.token0),
    token1RestCurrencyInfo: listPoolsTokenSummaryToCurrencyInfo(summaries?.token1),
    ...overrides,
  })
}

export function createV4WrappedNativePositionState(
  overrides: Partial<PositionState> = {},
): PositionState {
  return {
    ...DEFAULT_POSITION_STATE,
    protocolVersion: ProtocolVersion.V4,
    currencyInputs: {
      [PositionField.TOKEN0]: V4_WRAPPED_NATIVE_CURRENCIES[0],
      [PositionField.TOKEN1]: V4_WRAPPED_NATIVE_CURRENCIES[1],
    },
    ...overrides,
  }
}
