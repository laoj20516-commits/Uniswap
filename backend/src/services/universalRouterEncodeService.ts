/**
 * Universal Router Encode Service
 *
 * 从 ClassicQuoteData（已有 route/quote）编码出 Universal Router 的 commands + inputs，
 * 供前端调用 UniversalRouter.execute(commands, inputs, deadline)。
 * 使用本地 @laotl5342/universal-router 的 RoutePlanner，与 router-sdk 的 Trade 解耦：
 * 路由与报价由 quoteService 提供，此处仅做「合约调用形态」编码。
 */

import { pack } from '@ethersproject/solidity'
import { BigNumber } from '@ethersproject/bignumber'
import { RoutePlanner, CommandType } from '@laotl5342/universal-router/planner'
import {
  MSG_SENDER,
  ADDRESS_THIS,
  SOURCE_MSG_SENDER,
} from '@laotl5342/universal-router/constants'
import { getWrappedNativeAddress, getUniversalRouterAddress, type UniversalRouterVersion } from './quoteService.addresses.js'
import type { ClassicQuoteData, V3PoolInRoute, V2PoolInRoute, V4PoolInRoute } from './quoteService.types.js'
import { getLogger } from '../utils/logger.js'

/** 是否为原生代币占位地址（0x0000... 或 0xeee...，与 Trading API 约定一致） */
function isNativePlaceholder(addr: string): boolean {
  if (!addr || typeof addr !== 'string') {return false}
  const lower = addr.toLowerCase()
  return (
    lower === '0x0000000000000000000000000000000000000000' ||
    lower === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee'
  )
}

/** 将 Classic 报价中的一条 path 编码为 V3 的 bytes path（address, fee, address, ...） */
function encodeV3PathFromRoute(
  path: (V3PoolInRoute | V2PoolInRoute | V4PoolInRoute)[],
  exactOutput: boolean
): string | null {
  const v3Only = path.every((p) => p.type === 'v3-pool') ? (path as V3PoolInRoute[]) : null
  if (!v3Only || v3Only.length === 0) {return null}
  const types: string[] = []
  const values: (string | number)[] = []
  for (let i = 0; i < v3Only.length; i++) {
    const pool = v3Only[i]
    const fee = typeof pool.fee === 'string' ? parseInt(pool.fee, 10) : pool.fee
    if (i === 0) {
      types.push('address', 'uint24', 'address')
      values.push(pool.tokenIn.address, fee, pool.tokenOut.address)
    } else {
      types.push('uint24', 'address')
      values.push(fee, pool.tokenOut.address)
    }
  }
  if (exactOutput) {
    return pack(types.reverse(), values.reverse())
  }
  return pack(types, values)
}

/** 将 Classic 报价中的一条 path 编码为 V2 的 address[] */
function getV2PathAddresses(path: (V3PoolInRoute | V2PoolInRoute | V4PoolInRoute)[]): string[] | null {
  const v2Only = path.every((p) => p.type === 'v2-pool') ? (path as V2PoolInRoute[]) : null
  if (!v2Only || v2Only.length === 0) {return null}
  const addresses: string[] = [v2Only[0].tokenIn.address]
  for (const p of v2Only) {
    addresses.push(p.tokenOut.address)
  }
  return addresses
}

export interface UniversalRouterEncodeOptions {
  /** 接收方地址；不传则用 MSG_SENDER */
  recipient?: string
  /** 滑点容忍（0-100 的数值，如 0.5 表示 0.5%） */
  slippageTolerance?: number
  /** 截止时间（Unix 秒）；不传则用默认 2000000000 */
  deadline?: number
  /** Universal Router 版本（与 x-universal-router-version 一致），默认 '2.0' */
  universalRouterVersion?: UniversalRouterVersion
}

export interface UniversalRouterEncoded {
  commands: string
  inputs: string[]
  deadline: number
  /** 该版本 Universal Router 合约地址（供前端/swap 调用的 to）；链未配置时为 null */
  routerAddress: string | null
}

const DEFAULT_DEADLINE = 2000000000

/**
 * 从 Classic 报价编码 Universal Router 的 execute(commands, inputs, deadline)。
 * 仅处理单一路径（route[0]）；多路径/分拆可后续扩展。
 */
export async function encodeUniversalRouterFromClassicQuote(
  quote: ClassicQuoteData,
  options: UniversalRouterEncodeOptions = {}
): Promise<UniversalRouterEncoded | null> {
  const chainId = quote.chainId ?? 0
  const route = quote.route
  if (!route || route.length === 0) {
    getLogger().debug('universalRouterEncodeService', 'encodeUniversalRouterFromClassicQuote', 'Empty route')
    return null
  }

  const weth = await getWrappedNativeAddress(chainId)
  const tokenIn = (quote.input?.token ?? '').toLowerCase()
  const tokenOut = (quote.output?.token ?? '').toLowerCase()
  const isExactInput = quote.tradeType === 'EXACT_INPUT'
  const amountRaw = quote.amount
  const quoteRaw = quote.quote
  const slippage = options.slippageTolerance ?? quote.slippage ?? 0
  const recipient = options.recipient ?? quote.output?.recipient ?? quote.swapper ?? MSG_SENDER
  const deadline = options.deadline ?? DEFAULT_DEADLINE

  const amountBN = BigNumber.from(amountRaw)
  const quoteBN = BigNumber.from(quoteRaw)
  const slippageBips = Math.min(10000, Math.max(0, Math.floor(slippage * 100)))
  const minAmountOut = isExactInput
    ? quoteBN.mul(10000 - slippageBips).div(10000)
    : quoteBN
  const maxAmountIn = isExactInput
    ? amountBN
    : amountBN.mul(10000 + slippageBips).div(10000)

  const planner = new RoutePlanner()
  const isNativeIn = isNativePlaceholder(tokenIn)
  const isNativeOut = isNativePlaceholder(tokenOut)

  if (isNativeIn && weth) {
    planner.addCommand(CommandType.WRAP_ETH, [ADDRESS_THIS, amountBN.toString()])
  }

  const firstPath = route[0]
  if (!firstPath || firstPath.length === 0) {
    getLogger().warn('universalRouterEncodeService', 'encodeUniversalRouterFromClassicQuote', 'First path empty')
    return null
  }

  const v3Path = encodeV3PathFromRoute(firstPath, !isExactInput)
  const v2Path = getV2PathAddresses(firstPath)

  if (v3Path) {
    const swapRecipient = isNativeOut ? ADDRESS_THIS : recipient
    if (isExactInput) {
      planner.addCommand(CommandType.V3_SWAP_EXACT_IN, [
        swapRecipient,
        amountBN.toString(),
        minAmountOut.toString(),
        v3Path,
        SOURCE_MSG_SENDER,
      ])
    } else {
      planner.addCommand(CommandType.V3_SWAP_EXACT_OUT, [
        swapRecipient,
        quoteBN.toString(),
        maxAmountIn.toString(),
        v3Path,
        SOURCE_MSG_SENDER,
      ])
    }
  } else if (v2Path) {
    const swapRecipient = isNativeOut ? ADDRESS_THIS : recipient
    if (isExactInput) {
      planner.addCommand(CommandType.V2_SWAP_EXACT_IN, [
        swapRecipient,
        amountBN.toString(),
        minAmountOut.toString(),
        v2Path,
        SOURCE_MSG_SENDER,
      ])
    } else {
      planner.addCommand(CommandType.V2_SWAP_EXACT_OUT, [
        swapRecipient,
        quoteBN.toString(),
        maxAmountIn.toString(),
        v2Path,
        SOURCE_MSG_SENDER,
      ])
    }
  } else {
    getLogger().warn('universalRouterEncodeService', 'encodeUniversalRouterFromClassicQuote', 'Unsupported mixed or empty path')
    return null
  }

  if (isNativeOut) {
    planner.addCommand(CommandType.UNWRAP_WETH, [recipient, minAmountOut.toString()])
  }

  const version = options.universalRouterVersion ?? '2.0'
  const routerAddress = getUniversalRouterAddress(chainId, version)

  return {
    commands: planner.commands,
    inputs: planner.inputs,
    deadline,
    routerAddress,
  }
}
