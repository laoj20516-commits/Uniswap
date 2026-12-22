/**
 * V4 Router Encode Service
 *
 * 从 ClassicQuoteData（route 含 v4-pool）编码 V4RouterWithNative.unlock(unlockData)。
 * unlockData = abi.encode(bytes actions, bytes[] params)；与 packages/v4-periphery V4RouterEncoder 一致。
 */

import { defaultAbiCoder, Interface } from '@ethersproject/abi'
import { flatV4ToPoolKeyAndDirection } from '@uniswap/trading-api-route-types'
import { getV4RouterWithNativeAddress } from './quoteService.addresses.js'
import type { ClassicQuoteData, V4PoolInRoute, V4PoolKey } from './quoteService.types.js'
import { getLogger } from '../utils/logger.js'

const SWAP_EXACT_IN_SINGLE = 0x06
const SWAP_EXACT_OUT_SINGLE = 0x08
const WRAP = 0x15

const NATIVE_PLACEHOLDER = '0x0000000000000000000000000000000000000000'

function isNativeAddress(addr: string): boolean {
  const lower = (addr ?? '').toLowerCase()
  return lower === NATIVE_PLACEHOLDER || lower === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee'
}

function encodeSwapExactInSingleParams(
  poolKey: V4PoolKey,
  zeroForOne: boolean,
  amountIn: string,
  amountOutMinimum: string,
  hookData: string = '0x'
): string {
  return defaultAbiCoder.encode(
    ['tuple(tuple(address,address,uint24,int24,address),bool,uint128,uint128,bytes)'],
    [
      [
        [poolKey.currency0, poolKey.currency1, poolKey.fee, poolKey.tickSpacing, poolKey.hooks],
        zeroForOne,
        amountIn,
        amountOutMinimum,
        hookData,
      ],
    ]
  )
}

function encodeSwapExactOutSingleParams(
  poolKey: V4PoolKey,
  zeroForOne: boolean,
  amountOut: string,
  amountInMaximum: string,
  hookData: string = '0x'
): string {
  return defaultAbiCoder.encode(
    ['tuple(tuple(address,address,uint24,int24,address),bool,uint128,uint128,bytes)'],
    [
      [
        [poolKey.currency0, poolKey.currency1, poolKey.fee, poolKey.tickSpacing, poolKey.hooks],
        zeroForOne,
        amountOut,
        amountInMaximum,
        hookData,
      ],
    ]
  )
}

function encodeUnlock(actions: number[], params: string[]): string {
  const actionsHex = '0x' + actions.map((b) => b.toString(16).padStart(2, '0')).join('')
  return defaultAbiCoder.encode(['bytes', 'bytes[]'], [actionsHex, params])
}

export interface V4RouterEncodeOptions {
  recipient?: string
  slippageTolerance?: number
  deadline?: number
}

export interface V4RouterEncoded {
  calldata: string
  value: string
  routerAddress: string
}

/**
 * 从 ClassicQuoteData 编码 V4RouterWithNative.unlock(unlockData)。
 * 仅当 route 为单路径且全部为 v4-pool 时有效。
 */
export async function encodeV4RouterUnlockFromQuote(
  quote: ClassicQuoteData,
  options: V4RouterEncodeOptions = {}
): Promise<V4RouterEncoded | null> {
  const chainId = quote.chainId ?? 0
  const routerAddress = getV4RouterWithNativeAddress(chainId)
  if (!routerAddress) {
    getLogger().warn('v4RouterEncodeService', 'encodeV4RouterUnlockFromQuote', 'V4RouterWithNative not configured', { chainId })
    return null
  }

  const route = quote.route
  if (!route || route.length === 0) {return null}
  const path = route[0]
  if (!path || path.length === 0) {return null}

  const allV4 = path.every((p) => p.type === 'v4-pool')
  if (!allV4) {return null}

  const v4Path = path.filter((p): p is V4PoolInRoute => p.type === 'v4-pool')
  const isExactInput = quote.tradeType === 'EXACT_INPUT'
  const amountRaw = quote.amount
  const quoteRaw = quote.quote
  const slippageBips = Math.min(10000, Math.max(0, Math.floor((options.slippageTolerance ?? quote.slippage ?? 0) * 100)))
  const tokenInAddr = (quote.input?.token ?? v4Path[0].tokenIn.address).toLowerCase()
  const isNativeIn = isNativeAddress(tokenInAddr)

  const actions: number[] = []
  const params: string[] = []

  if (isNativeIn) {
    actions.push(WRAP)
    params.push(defaultAbiCoder.encode(['uint256'], [amountRaw]))
  }

  for (let i = 0; i < v4Path.length; i++) {
    const hop = v4Path[i]
    const { poolKey, zeroForOne } = flatV4ToPoolKeyAndDirection(hop)
    const amountIn = hop.amountIn ?? amountRaw
    const amountOut = hop.amountOut ?? quoteRaw
    const minOut = isExactInput
      ? (BigInt(amountOut) * BigInt(10000 - slippageBips) / BigInt(10000)).toString()
      : amountOut
    const maxIn = isExactInput
      ? amountIn
      : (BigInt(amountIn) * BigInt(10000 + slippageBips) / BigInt(10000)).toString()

    if (isExactInput) {
      actions.push(SWAP_EXACT_IN_SINGLE)
      params.push(encodeSwapExactInSingleParams(poolKey, zeroForOne, amountIn, minOut, '0x'))
    } else {
      actions.push(SWAP_EXACT_OUT_SINGLE)
      params.push(encodeSwapExactOutSingleParams(poolKey, zeroForOne, amountOut, maxIn, '0x'))
    }
  }

  const unlockData = encodeUnlock(actions, params)
  const iface = new Interface(['function unlock(bytes calldata unlockData) external payable'])
  const calldata = iface.encodeFunctionData('unlock', [unlockData])
  const value = isNativeIn ? amountRaw : '0'

  return { calldata, value, routerAddress }
}

export async function canEncodeQuoteAsV4(quote: ClassicQuoteData): Promise<boolean> {
  const chainId = quote.chainId ?? 0
  if (!getV4RouterWithNativeAddress(chainId)) {return false}
  const path = quote.route?.[0]
  if (!path?.length) {return false}
  return path.every((p) => p.type === 'v4-pool')
}
