/**
 * Unit tests for production Universal Router V4 action encoding.
 */
import { describe, expect, it } from '@jest/globals'
import { defaultAbiCoder } from '@ethersproject/abi'
import { ETH_ADDRESS, MAX_UINT } from '@laotl5342/universal-router/constants'
import type { V4PoolInRoute } from './quoteService.types.js'
import { encodeV4SwapActionsFromPath, normalizeV4CurrencyAddress } from './v4UniversalRouterActions.js'

const USDT = '0xdAC17F958D2ee523a2206206994597C13D831ec7'
const ETH = '0x0000000000000000000000000000000000000000'

function ethUsdtHop(): V4PoolInRoute {
  return {
    type: 'v4-pool',
    address: '0x00000000000000000000000000000000000000aa',
    tokenIn: { address: ETH, chainId: 1, decimals: '18', symbol: 'ETH' },
    tokenOut: { address: USDT, chainId: 1, decimals: '6', symbol: 'USDT' },
    fee: '500',
    tickSpacing: '10',
    hooks: ETH,
    liquidity: '1000000000000000000',
    sqrtRatioX96: '79228162514264337593543950336',
    tickCurrent: '0',
    amountIn: '1000000000000000000',
    amountOut: '2000000000',
  }
}

describe('v4UniversalRouterActions', () => {
  it('normalizes native placeholders to AddressZero', () => {
    expect(normalizeV4CurrencyAddress(ETH)).toBe(ETH_ADDRESS)
    expect(normalizeV4CurrencyAddress('0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE')).toBe(ETH_ADDRESS)
  })

  it('encodes single-hop exact-in as SWAP_EXACT_IN_SINGLE + SETTLE_ALL + TAKE_ALL', () => {
    const encoded = encodeV4SwapActionsFromPath([ethUsdtHop()], {
      isExactInput: true,
      amountIn: '1000000000000000000',
      amountOut: '2000000000',
      amountOutMinimum: '1990000000',
      amountInMaximum: '1000000000000000000',
    })
    expect(encoded).not.toBeNull()
    expect(encoded!.actions).toBe('0x060c0f')
    expect(encoded!.params).toHaveLength(3)

    const settle = defaultAbiCoder.decode(['address', 'uint256'], encoded!.params[1])
    expect(settle[0].toLowerCase()).toBe(ETH_ADDRESS.toLowerCase())
    expect(settle[1].toHexString()).toBe(MAX_UINT)

    const take = defaultAbiCoder.decode(['address', 'uint256'], encoded!.params[2])
    expect(take[0].toLowerCase()).toBe(USDT.toLowerCase())
    expect(take[1].toNumber()).toBe(0)
  })

  it('settles from router when settleFromRouter is set (WRAP_ETH path)', () => {
    const encoded = encodeV4SwapActionsFromPath([ethUsdtHop()], {
      isExactInput: true,
      amountIn: '1000000000000000000',
      amountOut: '2000000000',
      amountOutMinimum: '1990000000',
      amountInMaximum: '1000000000000000000',
      settleFromRouter: true,
    })
    expect(encoded).not.toBeNull()
    expect(encoded!.actions).toBe('0x060b0f')
    const settle = defaultAbiCoder.decode(['address', 'uint256', 'bool'], encoded!.params[1])
    expect(settle[2]).toBe(false)
  })
})
