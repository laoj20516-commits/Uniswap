import { act } from '@testing-library/react'
import { Percent } from '@uniswap/sdk-core'
import store from 'state'
import { RouterPreference } from 'state/routing/types'
import { useRouterPreference, useUserSlippageTolerance } from 'state/user/hooks'
import { updateUserSlippageTolerance } from 'state/user/reducer'
import { SlippageTolerance } from 'state/user/types'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { deserializeToken, serializeToken } from 'uniswap/src/utils/currency'

describe('serializeToken', () => {
  it('serializes the token', () => {
    expect(serializeToken(USDC_MAINNET)).toEqual({
      chainId: 1,
      decimals: 6,
      name: 'USD//C',
      symbol: 'USDC',
      address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      bypassChecksum: false,
    })
  })
})

describe('deserializeToken', () => {
  it('deserializes the token', () => {
    expect(deserializeToken(serializeToken(USDC_MAINNET))).toEqual(USDC_MAINNET)
  })
})

describe('useUserSlippageTolerance', () => {
  it('returns `auto` when user has not set a custom slippage', async () => {
    const {
      result: {
        current: [slippage],
      },
    } = await renderHookAndFlush(() => useUserSlippageTolerance())
    expect(slippage).toEqual(SlippageTolerance.Auto)
  })
  it('returns `Percent` when user has set a custom slippage', async () => {
    store.dispatch(updateUserSlippageTolerance({ userSlippageTolerance: 50 }))
    const {
      result: {
        current: [slippage],
      },
    } = await renderHookAndFlush(() => useUserSlippageTolerance())
    expect(slippage).toBeInstanceOf(Percent)
  })
  it('stores default slippage as `auto`', async () => {
    const {
      result: {
        current: [, setSlippage],
      },
    } = await renderHookAndFlush(() => useUserSlippageTolerance())
    act(() => setSlippage(SlippageTolerance.Auto))
    expect(store.getState().user.userSlippageTolerance).toBe(SlippageTolerance.Auto)
  })
  it('stores custom slippage as `number`', async () => {
    const {
      result: {
        current: [, setSlippage],
      },
    } = await renderHookAndFlush(() => useUserSlippageTolerance())
    act(() => setSlippage(new Percent(5, 10_000)))
    expect(store.getState().user.userSlippageTolerance).toBe(5)
  })
})

describe('useRouterPreference', () => {
  it('returns `x` by default', async () => {
    const {
      result: {
        current: [routerPreference],
      },
    } = await renderHookAndFlush(() => useRouterPreference())
    expect(routerPreference).toBe(RouterPreference.X)
  })
})
