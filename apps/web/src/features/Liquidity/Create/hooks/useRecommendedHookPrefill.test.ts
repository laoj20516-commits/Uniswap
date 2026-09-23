import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { act, renderHook, waitFor } from 'test-utils/renderHookUnit'
import { useState } from 'react'
import { useRecommendedHookPrefill } from 'features/Liquidity/Create/hooks/useRecommendedPermissionedHook'
import { DEFAULT_POSITION_STATE, type PositionState } from 'pages/Pool/Positions/create/types'
import { DAI, USDC } from 'uniswap/src/test/fixtures'

const RECOMMENDED = '0x3333333333333333333333333333333333333333'

jest.mock('features/Liquidity/Create/hooks/usePermissionedSwapPair', () => ({
  usePermissionedSwapPair: () => ({
    isPermissioned: true,
    isLoading: false,
  }),
}))

jest.mock('uniswap/src/data/rest/getPools', () => ({
  useGetPoolsByTokens: () => ({
    data: {
      pools: [
        {
          hooks: { address: RECOMMENDED },
          totalLiquidityUsd: '100',
          liquidity: '10',
        },
      ],
    },
    isLoading: false,
    isError: false,
  }),
}))

function usePrefillHarness(options: { hook?: string; urlHook?: string }) {
  const [positionState, setPositionState] = useState<PositionState>({
    ...DEFAULT_POSITION_STATE,
    protocolVersion: ProtocolVersion.V4,
    hook: options.hook,
  })

  useRecommendedHookPrefill({
    tokenA: USDC,
    tokenB: DAI,
    protocolVersion: ProtocolVersion.V4,
    hook: positionState.hook,
    urlHook: options.urlHook,
    setPositionState,
  })

  return { positionState, setPositionState }
}

describe('useRecommendedHookPrefill', () => {
  it('should apply the recommended hook once when none is set', async () => {
    const { result } = renderHook(() => usePrefillHarness({}))

    await waitFor(() => {
      expect(result.current.positionState.hook?.toLowerCase()).toBe(RECOMMENDED)
    })
    expect(result.current.positionState.userApprovedHook).toBeUndefined()
  })

  it('should not overwrite an explicit hook', () => {
    const existing = '0x4444444444444444444444444444444444444444'
    const { result } = renderHook(() => usePrefillHarness({ hook: existing }))
    expect(result.current.positionState.hook).toBe(existing)
  })

  it('should not overwrite a URL hook', () => {
    const { result } = renderHook(() =>
      usePrefillHarness({ urlHook: '0x5555555555555555555555555555555555555555' }),
    )
    expect(result.current.positionState.hook).toBeUndefined()
  })

  it('should not re-apply after the user clears the suggestion', async () => {
    const { result } = renderHook(() => usePrefillHarness({}))

    await waitFor(() => {
      expect(result.current.positionState.hook?.toLowerCase()).toBe(RECOMMENDED)
    })

    act(() => {
      result.current.setPositionState((state) => ({ ...state, hook: undefined }))
    })

    await waitFor(() => {
      expect(result.current.positionState.hook).toBeUndefined()
    })
  })
})
