/**
 * Real stack for {@link usePoolActiveLiquidity} in {@link usePoolTickData}: `useAllV3TicksQuery` /
 * `useAllV4TicksQuery` go through Apollo + {@link AllV3TicksDocument} / {@link AllV4TicksDocument}
 * (no `types-and-hooks` stub). REST `ListPools` stays mocked like production-adjacent chart tests.
 */
import type { MockedResponse } from '@apollo/client/testing'
import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { V3_CORE_FACTORY_ADDRESSES } from '@uniswap/sdk-core'
import { FeeAmount, Pool as V3Pool, TICK_SPACINGS } from '@laotl5342/v3-sdk'
import { Pool as V4Pool } from '@uniswap/v4-sdk'
import { ZERO_ADDRESS } from 'constants/misc'
import { usePoolActiveLiquidity } from 'hooks/usePoolTickData'
import { flushMockedApolloMacrotasks } from 'test-utils/apolloMockFlush'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import { waitFor } from 'test-utils/render'
import { USDC_MAINNET, USDT } from 'uniswap/src/constants/tokens'
import {
  AllV3TicksDocument,
  AllV4TicksDocument,
  Chain,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import JSBI from 'jsbi'
import type { TickProcessed } from '~/features/Liquidity/utils/computeSurroundingTicks'

const MAX_TICK_PAGE = 1000

const TEST_V3_POOL_ADDRESS_LOWER = V3Pool.getAddress(
  USDC_MAINNET.wrapped,
  USDT.wrapped,
  FeeAmount.LOWEST,
  undefined,
  V3_CORE_FACTORY_ADDRESSES[UniverseChainId.Mainnet],
).toLowerCase()

const TEST_V4_POOL_ID = V4Pool.getPoolId(
  USDC_MAINNET,
  USDT,
  FeeAmount.LOWEST,
  TICK_SPACINGS[FeeAmount.LOWEST],
  ZERO_ADDRESS,
)

const mockUseGetPoolsByTokens = jest.fn()

jest.mock('uniswap/src/data/rest/getPools', () => ({
  useGetPoolsByTokens: (...args: unknown[]) => mockUseGetPoolsByTokens(...args),
}))

jest.mock('state/multichain/useMultichainContext', () => ({
  useMultichainContext: () => ({ chainId: UniverseChainId.Mainnet }),
}))

jest.mock('uniswap/src/features/chains/hooks/useEnabledChains', () => ({
  useEnabledChains: () => ({ defaultChainId: UniverseChainId.Mainnet }),
}))

jest.mock('uniswap/src/features/chains/hooks/useSupportedChainId', () => ({
  useSupportedChainId: (id: UniverseChainId) => id,
  useSupportedChainIdWithConnector: (id: UniverseChainId | undefined) => id,
}))

function graphqlTicksV3() {
  const ticks = [
    { __typename: 'V3PoolTick' as const, tick: -10, liquidityNet: '0', price0: '1', price1: '1' },
    {
      __typename: 'V3PoolTick' as const,
      tick: 0,
      liquidityNet: '1500000000000000000000',
      price0: '1',
      price1: '1',
    },
    { __typename: 'V3PoolTick' as const, tick: 10, liquidityNet: '0', price0: '1', price1: '1' },
  ]

  return {
    data: {
      v3Pool: {
        __typename: 'V3Pool' as const,
        id: `${Chain.Ethereum}_${TEST_V3_POOL_ADDRESS_LOWER}`,
        ticks,
      },
    },
  }
}

function graphqlTicksV4() {
  const ticks = [
    { __typename: 'V4PoolTick' as const, tick: -10, liquidityNet: '0', price0: '1', price1: '1' },
    {
      __typename: 'V4PoolTick' as const,
      tick: 0,
      liquidityNet: '1500000000000000000000',
      price0: '1',
      price1: '1',
    },
    { __typename: 'V4PoolTick' as const, tick: 10, liquidityNet: '0', price0: '1', price1: '1' },
  ]

  return {
    data: {
      v4Pool: {
        __typename: 'V4Pool' as const,
        id: `${Chain.Ethereum}_${TEST_V4_POOL_ID}`,
        ticks,
      },
    },
  }
}

function allV3TicksFirstPageMock(): MockedResponse {
  return {
    request: { query: AllV3TicksDocument },
    variableMatcher: (variables: Record<string, unknown>) =>
      variables.chain === Chain.Ethereum &&
      String(variables.address ?? '').toLowerCase() === TEST_V3_POOL_ADDRESS_LOWER &&
      variables.skip === 0 &&
      variables.first === MAX_TICK_PAGE,
    maxUsageCount: Number.MAX_SAFE_INTEGER,
    result: graphqlTicksV3(),
  }
}

function allV4TicksFirstPageMock(): MockedResponse {
  return {
    request: { query: AllV4TicksDocument },
    variableMatcher: (variables: Record<string, unknown>) =>
      variables.chain === Chain.Ethereum &&
      variables.poolId === TEST_V4_POOL_ID &&
      variables.skip === 0 &&
      variables.first === MAX_TICK_PAGE,
    maxUsageCount: Number.MAX_SAFE_INTEGER,
    result: graphqlTicksV4(),
  }
}

function defaultRestPool() {
  return {
    data: {
      pools: [
        {
          tick: 0,
          liquidity: '1000000000000',
          sqrtPriceX96: '79228162514264337593543950336',
        },
      ],
    },
    isLoading: false,
  }
}

function expectNonNegativeLiquidityActive(data: TickProcessed[] | undefined) {
  expect(data?.length).toBeGreaterThan(0)
  for (const row of data ?? []) {
    expect(JSBI.lessThan(row.liquidityActive, JSBI.BigInt(0))).toBe(false)
  }
}

describe('usePoolActiveLiquidity (usePoolTickData integration, real Apollo)', () => {
  jest.setTimeout(120_000)

  beforeEach(() => {
    mockUseGetPoolsByTokens.mockImplementation((_input: unknown, enabled = true) => {
      if (enabled === false) {
        return { data: undefined, isLoading: false }
      }
      return defaultRestPool()
    })
  })

  afterEach(() => {
    mockUseGetPoolsByTokens.mockReset()
  })

  it('V3: builds TickProcessed via AllV3Ticks + computeSurroundingTicks; activeTick 0 when REST tick is 0', async () => {
    const { result } = await renderHookAndFlush(
      () =>
        usePoolActiveLiquidity({
          currencyA: USDC_MAINNET,
          currencyB: USDT,
          feeAmount: FeeAmount.LOWEST,
          version: ProtocolVersion.V3,
          chainId: UniverseChainId.Mainnet,
          tickSpacing: TICK_SPACINGS[FeeAmount.LOWEST],
          poolId: TEST_V3_POOL_ADDRESS_LOWER,
          skip: false,
        }),
      { apolloMocks: [allV3TicksFirstPageMock()] },
    )

    await flushMockedApolloMacrotasks()

    await waitFor(
      () => {
        expect(result.current.isLoading).toBe(false)
        expect(result.current.activeTick).toBe(0)
        expect(result.current.currentTick).toBe(0)
        expectNonNegativeLiquidityActive(result.current.data)
      },
      { timeout: 60_000 },
    )
  })

  it('V4: builds TickProcessed via AllV4Ticks + computeSurroundingTicks', async () => {
    const { result } = await renderHookAndFlush(
      () =>
        usePoolActiveLiquidity({
          currencyA: USDC_MAINNET,
          currencyB: USDT,
          feeAmount: FeeAmount.LOWEST,
          version: ProtocolVersion.V4,
          chainId: UniverseChainId.Mainnet,
          tickSpacing: TICK_SPACINGS[FeeAmount.LOWEST],
          hooks: ZERO_ADDRESS,
          poolId: TEST_V4_POOL_ID,
          skip: false,
        }),
      { apolloMocks: [allV4TicksFirstPageMock()] },
    )

    await flushMockedApolloMacrotasks()

    await waitFor(
      () => {
        expect(result.current.isLoading).toBe(false)
        expect(result.current.activeTick).toBe(0)
        expectNonNegativeLiquidityActive(result.current.data)
      },
      { timeout: 60_000 },
    )
  })

  it('skip: true skips REST pool fetch and does not expose processed liquidity', async () => {
    const { result } = await renderHookAndFlush(
      () =>
        usePoolActiveLiquidity({
          currencyA: USDC_MAINNET,
          currencyB: USDT,
          feeAmount: FeeAmount.LOWEST,
          version: ProtocolVersion.V3,
          chainId: UniverseChainId.Mainnet,
          tickSpacing: TICK_SPACINGS[FeeAmount.LOWEST],
          poolId: TEST_V3_POOL_ADDRESS_LOWER,
          skip: true,
        }),
      { apolloMocks: [allV3TicksFirstPageMock()] },
    )

    await flushMockedApolloMacrotasks()

    await waitFor(
      () => {
        expect(result.current.isLoading).toBe(false)
        expect(result.current.data).toBeUndefined()
        expect(result.current.activeTick).toBeUndefined()
      },
      { timeout: 60_000 },
    )
    expect(mockUseGetPoolsByTokens.mock.calls.some((args) => args[1] === false)).toBe(true)
  })
})
