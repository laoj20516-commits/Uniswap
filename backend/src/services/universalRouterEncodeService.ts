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
  SOURCE_ROUTER,
} from '@laotl5342/universal-router/constants'
import { getWrappedNativeAddress, getUniversalRouterAddress, type UniversalRouterVersion } from './quoteService.addresses.js'
import type { ClassicQuoteData, V3PoolInRoute, V2PoolInRoute, V4PoolInRoute } from './quoteService.types.js'
import { encodeV4SwapActionsFromPath } from './v4UniversalRouterActions.js'
import { getLogger } from '../utils/logger.js'
import { isNativeAssetSymbol } from '../types/tradingApi.js'
import { hasNonZeroFotFees, normalizeFotFeeBps, tokenInRouteFotFieldsFromLocal } from './quoteService.fotFees.js'

/** 是否为原生代币占位地址或原生符号（0x0000... / 0xeee... / ETH / NATIVE 等） */
function isNativePlaceholder(addr: string): boolean {
  if (!addr || typeof addr !== 'string') {return false}
  const lower = addr.toLowerCase()
  if (
    lower === '0x0000000000000000000000000000000000000000' ||
    lower === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee'
  ) {
    return true
  }
  return isNativeAssetSymbol(addr)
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

type V2V3Hop = V2PoolInRoute | V3PoolInRoute

type PathSegment =
  | { kind: 'v2v3'; hops: V2V3Hop[] }
  | { kind: 'v4'; hops: V4PoolInRoute[] }

function splitPathIntoSegments(path: (V3PoolInRoute | V2PoolInRoute | V4PoolInRoute)[]): PathSegment[] {
  const segments: PathSegment[] = []
  for (const hop of path) {
    const isV4 = hop.type === 'v4-pool'
    const last = segments[segments.length - 1]
    if (isV4) {
      const v4Hop = hop as V4PoolInRoute
      if (last?.kind === 'v4') {
        last.hops.push(v4Hop)
      } else {
        segments.push({ kind: 'v4', hops: [v4Hop] })
      }
    } else {
      const v2v3Hop = hop as V2V3Hop
      if (last?.kind === 'v2v3') {
        last.hops.push(v2v3Hop)
      } else {
        segments.push({ kind: 'v2v3', hops: [v2v3Hop] })
      }
    }
  }
  return segments
}

function pathHasMixedPoolTypes(path: (V3PoolInRoute | V2PoolInRoute | V4PoolInRoute)[]): boolean {
  let hasV4 = false
  let hasV2V3 = false
  for (const hop of path) {
    if (hop.type === 'v4-pool') {
      hasV4 = true
    } else {
      hasV2V3 = true
    }
    if (hasV4 && hasV2V3) {
      return true
    }
  }
  return false
}

/** After WRAP_ETH, V3 path currencyIn must be WETH — not the native placeholder. */
function normalizeV3SegmentForNativeIn(
  hops: V3PoolInRoute[],
  weth: string | null,
  isNativeIn: boolean,
): V3PoolInRoute[] {
  if (!isNativeIn || !weth || hops.length === 0) {
    return hops
  }
  const firstIn = (hops[0].tokenIn.address ?? '').toLowerCase()
  if (!isNativePlaceholder(firstIn) && !isNativeAssetSymbol(hops[0].tokenIn.symbol ?? '')) {
    return hops
  }
  return hops.map((hop, index) =>
    index === 0 ? { ...hop, tokenIn: { ...hop.tokenIn, address: weth } } : hop,
  )
}

function readHopAmount(raw: string | undefined, fallback: BigNumber): BigNumber {
  if (!raw || raw === '0') {
    return fallback
  }
  try {
    return BigNumber.from(raw)
  } catch {
    return fallback
  }
}

/**
 * Output-token buy tax: PAY_PORTION keeps ERC20 on the router (ADDRESS_THIS).
 * Many FOT tokens revert on transfer-to-contract (`TRANSFER_FAILED`), so skip integrator portion.
 */
export function classicRouteOutputHasBuyFee(
  path: (V3PoolInRoute | V2PoolInRoute | V4PoolInRoute)[],
  chainId: number,
  tokenOutRaw: string,
): boolean {
  const last = path[path.length - 1]
  if (last && 'tokenOut' in last && last.tokenOut) {
    const wired = normalizeFotFeeBps(last.tokenOut.buyFeeBps)
    if (wired) {
      return true
    }
  }
  if (!tokenOutRaw || isNativePlaceholder(tokenOutRaw) || isNativeAssetSymbol(tokenOutRaw)) {
    return false
  }
  return hasNonZeroFotFees({
    buyFeeBps: tokenInRouteFotFieldsFromLocal(chainId, tokenOutRaw).buyFeeBps,
  })
}

/** True when UR can encode PAY_PORTION for this classic quote (ERC20 out, non-FOT). */
export function canTakeClassicOutputPortion(params: {
  tokenOutRaw: string
  route?: ClassicQuoteData['route'] | null
  chainId: number
}): boolean {
  const tokenOutRaw = params.tokenOutRaw ?? ''
  if (!tokenOutRaw || isNativePlaceholder(tokenOutRaw) || isNativeAssetSymbol(tokenOutRaw)) {
    return false
  }
  const firstPath = params.route?.[0]
  if (!firstPath || firstPath.length === 0) {
    return true
  }
  return !classicRouteOutputHasBuyFee(firstPath, params.chainId, tokenOutRaw)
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
  /**
   * msg.value for UniversalRouter.execute — must cover WRAP_ETH amount (exact-out includes slippage).
   * Zero when input is not native ETH.
   */
  value: string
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
  const tokenInRaw = quote.input?.token ?? ''
  const tokenOutRaw = quote.output?.token ?? ''
  const tokenIn = tokenInRaw.toLowerCase()
  const tokenOut = tokenOutRaw.toLowerCase()
  const isExactInput = quote.tradeType !== 'EXACT_OUTPUT'
  const amountRaw = quote.amount
  const quoteRaw = quote.quote
  const slippage = options.slippageTolerance ?? quote.slippage ?? 0
  const recipient = options.recipient ?? quote.output?.recipient ?? quote.swapper ?? MSG_SENDER
  const deadline = options.deadline ?? DEFAULT_DEADLINE

  const amountBN = BigNumber.from(amountRaw)
  const quoteBN = BigNumber.from(quoteRaw)
  // Trading API: EXACT_INPUT → amount=in, quote=out; EXACT_OUTPUT → amount=out, quote=in.
  const amountInRaw = isExactInput ? amountBN : quoteBN
  const amountOutRaw = isExactInput ? quoteBN : amountBN
  const slippageBips = Math.min(10000, Math.max(0, Math.floor(slippage * 100)))
  const minAmountOut = isExactInput
    ? amountOutRaw.mul(10000 - slippageBips).div(10000)
    : amountOutRaw
  const maxAmountIn = isExactInput
    ? amountInRaw
    : amountInRaw.mul(10000 + slippageBips).div(10000)

  const version = options.universalRouterVersion ?? '2.0'
  const planner = new RoutePlanner({ universalRouterVersion: version })
  // Addresses are lowercased; native symbols (ETH/NATIVE/…) must use original case for isNativeAssetSymbol.
  const isNativeIn = isNativePlaceholder(tokenIn) || isNativeAssetSymbol(tokenInRaw)
  const isNativeOut = isNativePlaceholder(tokenOut) || isNativeAssetSymbol(tokenOutRaw)

  const firstPath = route[0]
  if (!firstPath || firstPath.length === 0) {
    getLogger().warn('universalRouterEncodeService', 'encodeUniversalRouterFromClassicQuote', 'First path empty')
    return null
  }

  const portionBips = quote.portionBips ?? 0
  const portionRecipient = quote.portionRecipient?.trim()
  const outputHasBuyFee = classicRouteOutputHasBuyFee(firstPath, chainId, tokenOutRaw)
  const takeOutputPortion =
    portionBips > 0 &&
    Boolean(portionRecipient && /^0x[a-fA-F0-9]{40}$/.test(portionRecipient)) &&
    !isNativeOut &&
    !outputHasBuyFee

  // EXACT_OUTPUT + portion: elevate swap target so PAY_PORTION leaves the user with requested out
  // (SOR PortionProvider / routing-api flatFee semantics).
  let swapAmountOutRaw = amountOutRaw
  if (!isExactInput && takeOutputPortion && quote.portionAmount && quote.portionAmount !== '0') {
    try {
      swapAmountOutRaw = amountOutRaw.add(BigNumber.from(quote.portionAmount))
    } catch {
      swapAmountOutRaw = amountOutRaw
    }
  }

  // After WRAP_ETH to ADDRESS_THIS, swaps must pay from the router (official UR gas tests).
  const wrapNativeToWethV3V2 = Boolean(isNativeIn && weth)
  const tokenSource = wrapNativeToWethV3V2 ? SOURCE_ROUTER : SOURCE_MSG_SENDER
  let requiresNativeValue = false

  const v4Only = firstPath.every((p) => p.type === 'v4-pool')
  if (v4Only) {
    // Official production path: Universal Router V4_SWAP (0x10).
    // Native ETH pool (currency 0x0): settle via msg.value, no WRAP.
    // WETH pool + native quote input: WRAP_ETH then settle from router (payerIsUser=false).
    const v4Path = firstPath as V4PoolInRoute[]
    const hopIn = (v4Path[0].tokenIn.address ?? '').toLowerCase()
    const wethLower = (weth ?? '').toLowerCase()
    const wrapNativeToWeth = Boolean(isNativeIn && weth && hopIn === wethLower)
    const nativeV4Pool = Boolean(isNativeIn && (hopIn === '' || hopIn === '0x0000000000000000000000000000000000000000'))
    if (wrapNativeToWeth) {
      planner.addCommand(CommandType.WRAP_ETH, [ADDRESS_THIS, maxAmountIn.toString()])
      requiresNativeValue = true
    } else if (nativeV4Pool) {
      // Pool currency0 is native ETH — settle pulls msg.value.
      requiresNativeValue = true
    }
    const v4Actions = encodeV4SwapActionsFromPath(v4Path, {
      isExactInput,
      amountIn: amountInRaw.toString(),
      amountOut: swapAmountOutRaw.toString(),
      amountOutMinimum: minAmountOut.toString(),
      amountInMaximum: maxAmountIn.toString(),
      settleFromRouter: wrapNativeToWeth,
    })
    if (!v4Actions) {
      getLogger().warn('universalRouterEncodeService', 'encodeUniversalRouterFromClassicQuote', 'Failed to encode V4_SWAP actions')
      return null
    }
    planner.addCommand(CommandType.V4_SWAP, [v4Actions.actions, v4Actions.params])
  } else if (pathHasMixedPoolTypes(firstPath)) {
    // Production mixed path: e.g. ETH → USDC (V3) → apxUSD (V4). Intermediate ERC20 rests on UR (ADDRESS_THIS).
    const segments = splitPathIntoSegments(firstPath)
    if (segments.length === 0) {
      getLogger().warn('universalRouterEncodeService', 'encodeUniversalRouterFromClassicQuote', 'Mixed path has no segments')
      return null
    }

    if (wrapNativeToWethV3V2) {
      planner.addCommand(CommandType.WRAP_ETH, [ADDRESS_THIS, maxAmountIn.toString()])
      requiresNativeValue = true
    }

    let tokenSource: typeof SOURCE_MSG_SENDER | typeof SOURCE_ROUTER = wrapNativeToWethV3V2
      ? SOURCE_ROUTER
      : SOURCE_MSG_SENDER
    let priorSegmentOnRouter = wrapNativeToWethV3V2

    for (let segmentIndex = 0; segmentIndex < segments.length; segmentIndex++) {
      const segment = segments[segmentIndex]
      const isLastSegment = segmentIndex === segments.length - 1
      const swapRecipient =
        isLastSegment && !isNativeOut && !takeOutputPortion ? recipient : ADDRESS_THIS

      if (segment.kind === 'v2v3') {
        const v3Hops = segment.hops.filter((h): h is V3PoolInRoute => h.type === 'v3-pool')
        const v2Hops = segment.hops.filter((h): h is V2PoolInRoute => h.type === 'v2-pool')
        const v3Path =
          v3Hops.length === segment.hops.length
            ? encodeV3PathFromRoute(
                normalizeV3SegmentForNativeIn(v3Hops, weth, isNativeIn && segmentIndex === 0),
                !isExactInput,
              )
            : null
        const v2Path = v2Hops.length === segment.hops.length ? getV2PathAddresses(v2Hops) : null

        const segFirstIn = readHopAmount(
          segment.hops[0]?.amountIn,
          segmentIndex === 0 ? amountInRaw : BigNumber.from(0),
        )
        const segLastOut = readHopAmount(
          segment.hops[segment.hops.length - 1]?.amountOut,
          isLastSegment ? amountOutRaw : BigNumber.from(0),
        )
        const segMinOut = isExactInput
          ? isLastSegment
            ? minAmountOut
            : segLastOut
          : segLastOut
        const segMaxIn = isExactInput
          ? segFirstIn
          : isLastSegment
            ? maxAmountIn
            : segFirstIn
        const segSwapOut = isExactInput
          ? segLastOut
          : isLastSegment
            ? swapAmountOutRaw
            : segLastOut

        if (v3Path) {
          if (isExactInput) {
            planner.addCommand(CommandType.V3_SWAP_EXACT_IN, [
              swapRecipient,
              segFirstIn.toString(),
              segMinOut.toString(),
              v3Path,
              tokenSource,
            ])
          } else {
            planner.addCommand(CommandType.V3_SWAP_EXACT_OUT, [
              swapRecipient,
              segSwapOut.toString(),
              segMaxIn.toString(),
              v3Path,
              tokenSource,
            ])
          }
        } else if (v2Path) {
          if (isExactInput) {
            planner.addCommand(CommandType.V2_SWAP_EXACT_IN, [
              swapRecipient,
              segFirstIn.toString(),
              segMinOut.toString(),
              v2Path,
              tokenSource,
            ])
          } else {
            planner.addCommand(CommandType.V2_SWAP_EXACT_OUT, [
              swapRecipient,
              segSwapOut.toString(),
              segMaxIn.toString(),
              v2Path,
              tokenSource,
            ])
          }
        } else {
          getLogger().warn(
            'universalRouterEncodeService',
            'encodeUniversalRouterFromClassicQuote',
            'Unsupported mixed segment (expected uniform v2 or v3 hops)',
          )
          return null
        }

        priorSegmentOnRouter = true
        tokenSource = SOURCE_ROUTER
      } else {
        const v4Path = segment.hops
        const segFirstIn = readHopAmount(
          v4Path[0]?.amountIn,
          segmentIndex === 0 ? amountInRaw : BigNumber.from(0),
        )
        const segLastOut = readHopAmount(
          v4Path[v4Path.length - 1]?.amountOut,
          isLastSegment ? amountOutRaw : BigNumber.from(0),
        )
        const v4Actions = encodeV4SwapActionsFromPath(v4Path, {
          isExactInput,
          amountIn: segFirstIn.toString(),
          amountOut: (isExactInput ? segLastOut : isLastSegment ? swapAmountOutRaw : segLastOut).toString(),
          amountOutMinimum: (isExactInput
            ? isLastSegment
              ? minAmountOut
              : segLastOut
            : segLastOut
          ).toString(),
          amountInMaximum: (isExactInput
            ? segFirstIn
            : isLastSegment
              ? maxAmountIn
              : segFirstIn
          ).toString(),
          settleFromRouter: priorSegmentOnRouter,
        })
        if (!v4Actions) {
          getLogger().warn(
            'universalRouterEncodeService',
            'encodeUniversalRouterFromClassicQuote',
            'Failed to encode V4_SWAP actions for mixed path segment',
          )
          return null
        }
        planner.addCommand(CommandType.V4_SWAP, [v4Actions.actions, v4Actions.params])
        priorSegmentOnRouter = true
        tokenSource = SOURCE_ROUTER
      }
    }

    if (isNativeOut) {
      planner.addCommand(CommandType.UNWRAP_WETH, [recipient, minAmountOut.toString()])
    }
  } else {
    if (wrapNativeToWethV3V2) {
      planner.addCommand(CommandType.WRAP_ETH, [ADDRESS_THIS, maxAmountIn.toString()])
      requiresNativeValue = true
    }

    const v3Path = encodeV3PathFromRoute(firstPath, !isExactInput)
    const v2Path = getV2PathAddresses(firstPath)
    // When taking PAY_PORTION, keep ERC20 out on the router then SWEEP remainder to user.
    const swapRecipient = isNativeOut || takeOutputPortion ? ADDRESS_THIS : recipient

    if (v3Path) {
      if (isExactInput) {
        planner.addCommand(CommandType.V3_SWAP_EXACT_IN, [
          swapRecipient,
          amountInRaw.toString(),
          minAmountOut.toString(),
          v3Path,
          tokenSource,
        ])
      } else {
        planner.addCommand(CommandType.V3_SWAP_EXACT_OUT, [
          swapRecipient,
          swapAmountOutRaw.toString(),
          maxAmountIn.toString(),
          v3Path,
          tokenSource,
        ])
      }
    } else if (v2Path) {
      if (isExactInput) {
        planner.addCommand(CommandType.V2_SWAP_EXACT_IN, [
          swapRecipient,
          amountInRaw.toString(),
          minAmountOut.toString(),
          v2Path,
          tokenSource,
        ])
      } else {
        planner.addCommand(CommandType.V2_SWAP_EXACT_OUT, [
          swapRecipient,
          swapAmountOutRaw.toString(),
          maxAmountIn.toString(),
          v2Path,
          tokenSource,
        ])
      }
    } else {
      getLogger().warn(
        'universalRouterEncodeService',
        'encodeUniversalRouterFromClassicQuote',
        'Unsupported mixed or empty path',
      )
      return null
    }

    if (isNativeOut) {
      planner.addCommand(CommandType.UNWRAP_WETH, [recipient, minAmountOut.toString()])
    }
  }

  // Integrator / swap fee: PAY_PORTION of ERC20 output held by the router, then SWEEP user remainder.
  if (takeOutputPortion && portionRecipient) {
    const outTokenAddress =
      quote.output?.token && !isNativePlaceholder(quote.output.token)
        ? quote.output.token
        : tokenOutRaw
    if (outTokenAddress && !isNativePlaceholder(outTokenAddress) && !isNativeAssetSymbol(outTokenAddress)) {
      planner.addCommand(CommandType.PAY_PORTION, [outTokenAddress, portionRecipient, portionBips])
      // amountMinimum 0: PAY_PORTION already took bips; remainder goes to user (slippage enforced on swap).
      planner.addCommand(CommandType.SWEEP, [outTokenAddress, recipient, '0'])
    }
  }

  const routerAddress = getUniversalRouterAddress(chainId, version)

  return {
    commands: planner.commands,
    inputs: planner.inputs,
    deadline,
    routerAddress,
    // Exact-out WRAP_ETH encodes maxAmountIn (quote × (1+slippage)); msg.value must match.
    value: requiresNativeValue ? maxAmountIn.toString() : '0',
  }
}
