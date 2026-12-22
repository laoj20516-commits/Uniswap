/**
 * swapRouterEncodeService 专用测试夹具（非生产代码，勿从业务模块 import）。
 */

import type { ClassicQuoteData, DeepPartial, V3PoolInRoute } from './quoteService.types.js'

export const CLASSIC_FIXTURE_USDC_MAINNET = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
export const CLASSIC_FIXTURE_USDT_MAINNET = '0xdac17f958d2ee523a2206206994597c13d831ec7'

export function isPlainMergeableObject(v: unknown): v is Record<string, unknown> {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) {
    return false
  }
  const p = Object.getPrototypeOf(v)
  return p === Object.prototype || p === null
}

/**
 * 对齐 `lodash.merge`：普通对象递归、数组按下标深度合并。
 * 与 lodash 差异（夹具需要）：
 * - **根**上 patch 键为 `undefined`：从结果中**删除该键**（等同 `{ ...defaults, ...overrides }`，便于 `chainId: undefined`）。
 * - 嵌套对象里 `undefined`：仍与 lodash 一样**跳过**，不删子键。
 * - 根上 `route` 为数组时**整段替换**（lodash 无法用 `[]` 清空非空 route）。
 */
export function deepMergeQuoteFixture(base: unknown, patch: unknown, atRoot = true): unknown {
  if (patch === undefined) {
    return base
  }
  if (patch === null) {
    return null
  }
  if (Array.isArray(patch)) {
    if (!Array.isArray(base)) {
      return patch
    }
    const maxLen = Math.max(base.length, patch.length)
    const out: unknown[] = new Array(maxLen)
    for (let i = 0; i < maxLen; i++) {
      if (i >= patch.length) {
        out[i] = base[i]
      } else if (i >= base.length) {
        out[i] = patch[i]
      } else {
        out[i] = deepMergeQuoteFixture(base[i], patch[i], false)
      }
    }
    return out
  }
  if (isPlainMergeableObject(patch)) {
    const baseObj = isPlainMergeableObject(base) ? base : {}
    const out: Record<string, unknown> = { ...baseObj }
    for (const k of Object.keys(patch)) {
      const pv = patch[k]
      if (atRoot && pv === undefined) {
        delete out[k]
        continue
      }
      if (!atRoot && pv === undefined) {
        continue
      }
      if (atRoot && k === 'route' && Array.isArray(pv)) {
        out[k] = pv
        continue
      }
      out[k] = deepMergeQuoteFixture(out[k], pv, false)
    }
    return out
  }
  return patch
}

export function makeV3Hop(
  tokenIn: V3PoolInRoute['tokenIn'],
  tokenOut: V3PoolInRoute['tokenOut'],
): V3PoolInRoute {
  return {
    type: 'v3-pool',
    tokenIn,
    tokenOut,
    sqrtRatioX96: '79228162514264337593543950336',
    liquidity: '1000000000000000000',
    tickCurrent: '0',
    fee: '3000',
  }
}

export function baseClassic(overrides: DeepPartial<ClassicQuoteData> = {}): ClassicQuoteData {
  const tokenIn = {
    address: CLASSIC_FIXTURE_USDC_MAINNET,
    chainId: 1,
    symbol: 'USDC',
    decimals: '6',
  }
  const tokenOut = {
    address: CLASSIC_FIXTURE_USDT_MAINNET,
    chainId: 1,
    symbol: 'USDT',
    decimals: '6',
  }
  const defaults: ClassicQuoteData = {
    blockNumber: '19000000',
    amount: '1000000',
    amountDecimals: '6',
    quote: '999000',
    quoteDecimals: '6',
    quoteGasAdjusted: '999000',
    quoteGasAdjustedDecimals: '6',
    route: [[makeV3Hop(tokenIn, tokenOut)]],
    routeString: 'USDC/USDT',
    chainId: 1,
    tradeType: 'EXACT_INPUT',
    swapper: '0x0000000000000000000000000000000000000001',
    slippage: 0.5,
  }
  return deepMergeQuoteFixture(defaults, overrides) as ClassicQuoteData
}
