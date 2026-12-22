/**
 * WEB-3628 / E: jest.mock REST; GraphQL module replaced by minimal stub in
 * `packages/uniswap/src/test/mocks/` (no requireActual on full types-and-hooks bundle).
 */
import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { FeeAmount } from '@uniswap/v3-sdk'
import { waitFor } from '@testing-library/react'
import { usePoolActiveLiquidity } from 'hooks/usePoolTickData'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import { USDC_MAINNET, USDT } from 'uniswap/src/constants/tokens'
import * as ApiHooks from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { wireDefaultAppTestProviderGqlHooks } from 'uniswap/src/test/mocks/uniswapDataApiTypesAndHooks.minimal'

const mockUseGetPoolsByTokens = jest.fn()
jest.mock('uniswap/src/data/rest/getPools', () => ({
  useGetPoolsByTokens: (...args: unknown[]) => mockUseGetPoolsByTokens(...args),
}))

jest.mock('uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports, jest/no-mocks-import -- narrow test stub next to uniswap test helpers
  return require('uniswap/src/test/mocks/uniswapDataApiTypesAndHooks.minimal')
})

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

const stableV3Ticks = [
  { tick: -10, liquidityNet: '0' },
  { tick: 0, liquidityNet: '1000000000000' },
  { tick: 10, liquidityNet: '0' },
]
const stableV3PoolData = { v3Pool: { ticks: stableV3Ticks } }

describe('usePoolActiveLiquidity (integration, mocked IO)', () => {
  beforeEach(() => {
    wireDefaultAppTestProviderGqlHooks()
    mockUseGetPoolsByTokens.mockReturnValue({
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
    })

    jest.mocked(ApiHooks.useAllV3TicksQuery).mockReturnValue({
      data: stableV3PoolData,
      loading: false,
      error: undefined,
    } as ReturnType<typeof ApiHooks.useAllV3TicksQuery>)

    jest.mocked(ApiHooks.useAllV4TicksQuery).mockReturnValue({
      data: undefined,
      loading: false,
      error: undefined,
    } as ReturnType<typeof ApiHooks.useAllV4TicksQuery>)
  })

  afterEach(() => {
    mockUseGetPoolsByTokens.mockReset()
    jest.mocked(ApiHooks.useAllV3TicksQuery).mockReset()
    jest.mocked(ApiHooks.useAllV4TicksQuery).mockReset()
  })

  it('exposes activeTick 0 when REST tick is 0 (not treated as missing)', async () => {
    const { result } = await renderHookAndFlush(() =>
      usePoolActiveLiquidity({
        currencyA: USDC_MAINNET,
        currencyB: USDT,
        feeAmount: FeeAmount.LOWEST,
        version: ProtocolVersion.V3,
        chainId: UniverseChainId.Mainnet,
        tickSpacing: 1,
        poolId: '0x0000000000000000000000000000000000000001',
        skip: false,
      }),
    )

    await waitFor(
      () => {
        expect(result.current.activeTick).toBe(0)
        expect(result.current.data?.length).toBeGreaterThan(0)
      },
      { timeout: 8000 },
    )
  })
})
