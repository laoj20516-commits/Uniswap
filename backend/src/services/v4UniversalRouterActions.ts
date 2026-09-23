/**
 * Encode Uniswap v4 PoolManager actions for Universal Router `V4_SWAP` (command 0x10).
 * Matches production UR integration tests (SWAP_* + SETTLE_ALL + TAKE_ALL).
 */

import { defaultAbiCoder } from '@ethersproject/abi'
import { flatV4ToPoolKeyAndDirection, type V4PoolKey } from '@uniswap/trading-api-route-types'
import { ETH_ADDRESS, MAX_UINT } from '@laotl5342/universal-router/constants'
import type { V4PoolInRoute } from './quoteService.types.js'

/** v4-periphery Actions (swap / settle / take subset). */
export enum V4Actions {
  SWAP_EXACT_IN_SINGLE = 0x06,
  SWAP_EXACT_IN = 0x07,
  SWAP_EXACT_OUT_SINGLE = 0x08,
  SWAP_EXACT_OUT = 0x09,
  SETTLE = 0x0b,
  SETTLE_ALL = 0x0c,
  TAKE_ALL = 0x0f,
}

const POOL_KEY_STRUCT = '(address currency0,address currency1,uint24 fee,int24 tickSpacing,address hooks)'
const PATH_KEY_STRUCT = '(address intermediateCurrency,uint256 fee,int24 tickSpacing,address hooks,bytes hookData)'
const SWAP_EXACT_IN_SINGLE_STRUCT =
  '(' + POOL_KEY_STRUCT + ' poolKey,bool zeroForOne,uint128 amountIn,uint128 amountOutMinimum,bytes hookData)'
const SWAP_EXACT_IN_STRUCT =
  '(address currencyIn,' + PATH_KEY_STRUCT + '[] path,uint128 amountIn,uint128 amountOutMinimum)'
const SWAP_EXACT_OUT_SINGLE_STRUCT =
  '(' + POOL_KEY_STRUCT + ' poolKey,bool zeroForOne,uint128 amountOut,uint128 amountInMaximum,bytes hookData)'
const SWAP_EXACT_OUT_STRUCT =
  '(address currencyOut,' + PATH_KEY_STRUCT + '[] path,uint128 amountOut,uint128 amountInMaximum)'

const ABI_DEFINITION: Record<V4Actions, string[]> = {
  [V4Actions.SWAP_EXACT_IN_SINGLE]: [SWAP_EXACT_IN_SINGLE_STRUCT],
  [V4Actions.SWAP_EXACT_IN]: [SWAP_EXACT_IN_STRUCT],
  [V4Actions.SWAP_EXACT_OUT_SINGLE]: [SWAP_EXACT_OUT_SINGLE_STRUCT],
  [V4Actions.SWAP_EXACT_OUT]: [SWAP_EXACT_OUT_STRUCT],
  [V4Actions.SETTLE]: ['address', 'uint256', 'bool'],
  [V4Actions.SETTLE_ALL]: ['address', 'uint256'],
  [V4Actions.TAKE_ALL]: ['address', 'uint256'],
}

export function normalizeV4CurrencyAddress(addr: string): string {
  const lower = (addr ?? '').toLowerCase()
  if (
    lower === '0x0000000000000000000000000000000000000000' ||
    lower === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee'
  ) {
    return ETH_ADDRESS
  }
  return addr
}

function createAction(type: V4Actions, parameters: unknown[]): { action: V4Actions; encodedInput: string } {
  return {
    action: type,
    encodedInput: defaultAbiCoder.encode(ABI_DEFINITION[type], parameters),
  }
}

class V4ActionPlanner {
  actions = '0x'
  params: string[] = []

  addAction(type: V4Actions, parameters: unknown[]): void {
    const command = createAction(type, parameters)
    this.params.push(command.encodedInput)
    this.actions = this.actions.concat(command.action.toString(16).padStart(2, '0'))
  }
}

function encodeExactInPath(poolKeys: V4PoolKey[], currencyIn: string): Array<{
  intermediateCurrency: string
  fee: number
  tickSpacing: number
  hooks: string
  hookData: string
}> {
  let current = currencyIn
  const pathKeys: Array<{
    intermediateCurrency: string
    fee: number
    tickSpacing: number
    hooks: string
    hookData: string
  }> = []
  for (const poolKey of poolKeys) {
    const currencyOut =
      current.toLowerCase() === poolKey.currency0.toLowerCase() ? poolKey.currency1 : poolKey.currency0
    pathKeys.push({
      intermediateCurrency: currencyOut,
      fee: poolKey.fee,
      tickSpacing: poolKey.tickSpacing,
      hooks: poolKey.hooks,
      hookData: '0x',
    })
    current = currencyOut
  }
  return pathKeys
}

function encodeExactOutPath(poolKeys: V4PoolKey[], currencyOut: string): Array<{
  intermediateCurrency: string
  fee: number
  tickSpacing: number
  hooks: string
  hookData: string
}> {
  let current = currencyOut
  const pathKeys: Array<{
    intermediateCurrency: string
    fee: number
    tickSpacing: number
    hooks: string
    hookData: string
  }> = []
  for (let i = poolKeys.length; i > 0; i--) {
    const poolKey = poolKeys[i - 1]
    const currencyIn =
      current.toLowerCase() === poolKey.currency0.toLowerCase() ? poolKey.currency1 : poolKey.currency0
    pathKeys.unshift({
      intermediateCurrency: currencyIn,
      fee: poolKey.fee,
      tickSpacing: poolKey.tickSpacing,
      hooks: poolKey.hooks,
      hookData: '0x',
    })
    current = currencyIn
  }
  return pathKeys
}

/**
 * Build V4_SWAP payload `(bytes actions, bytes[] params)` for a pure v4 path.
 * Production pattern: swap action(s) → SETTLE_ALL(currencyIn) → TAKE_ALL(currencyOut).
 */
export function encodeV4SwapActionsFromPath(
  v4Path: V4PoolInRoute[],
  options: {
    isExactInput: boolean
    amountIn: string
    amountOut: string
    amountOutMinimum: string
    amountInMaximum: string
    /**
     * When true, settle input from the Universal Router itself (payerIsUser=false).
     * Required after WRAP_ETH → ADDRESS_THIS when the v4 hop currency is WETH but the quote input is native ETH.
     */
    settleFromRouter?: boolean
  },
): { actions: string; params: string[] } | null {
  if (!v4Path.length) {
    return null
  }

  const hops = v4Path.map((hop) => flatV4ToPoolKeyAndDirection(hop))
  const currencyIn = normalizeV4CurrencyAddress(v4Path[0].tokenIn.address)
  const currencyOut = normalizeV4CurrencyAddress(v4Path[v4Path.length - 1].tokenOut.address)
  const planner = new V4ActionPlanner()

  if (options.isExactInput) {
    if (v4Path.length === 1) {
      const { poolKey, zeroForOne } = hops[0]
      planner.addAction(V4Actions.SWAP_EXACT_IN_SINGLE, [
        {
          poolKey,
          zeroForOne,
          amountIn: options.amountIn,
          amountOutMinimum: options.amountOutMinimum,
          hookData: '0x',
        },
      ])
    } else {
      planner.addAction(V4Actions.SWAP_EXACT_IN, [
        {
          currencyIn,
          path: encodeExactInPath(
            hops.map((h) => h.poolKey),
            currencyIn,
          ),
          amountIn: options.amountIn,
          amountOutMinimum: options.amountOutMinimum,
        },
      ])
    }
  } else if (v4Path.length === 1) {
    const { poolKey, zeroForOne } = hops[0]
    planner.addAction(V4Actions.SWAP_EXACT_OUT_SINGLE, [
      {
        poolKey,
        zeroForOne,
        amountOut: options.amountOut,
        amountInMaximum: options.amountInMaximum,
        hookData: '0x',
      },
    ])
  } else {
    planner.addAction(V4Actions.SWAP_EXACT_OUT, [
      {
        currencyOut,
        path: encodeExactOutPath(
          hops.map((h) => h.poolKey),
          currencyOut,
        ),
        amountOut: options.amountOut,
        amountInMaximum: options.amountInMaximum,
      },
    ])
  }

  if (options.settleFromRouter) {
    // payerIsUser=false → pull WETH already on the router (post WRAP_ETH).
    planner.addAction(V4Actions.SETTLE, [currencyIn, options.amountIn, false])
  } else {
    planner.addAction(V4Actions.SETTLE_ALL, [currencyIn, MAX_UINT])
  }
  planner.addAction(V4Actions.TAKE_ALL, [currencyOut, 0])

  return { actions: planner.actions, params: planner.params }
}
