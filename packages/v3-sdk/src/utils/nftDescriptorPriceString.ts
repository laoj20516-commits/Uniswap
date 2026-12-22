import JSBI from 'jsbi'
import { TickMath } from './tickMath.js'

/** Matches `NFTDescriptor.sqrt10X128` (Q128.128 sqrt(10)). */
const SQRT10_X128 = 1076067327063303206878105757264492625226n

function jsbiToBigInt(v: JSBI): bigint {
  return BigInt(v.toString())
}

function mulDiv(a: bigint, b: bigint, denominator: bigint): bigint {
  return (a * b) / denominator
}

function absDiffUint(a: number, b: number): bigint {
  return BigInt(Math.abs(a - b))
}

/** Precompute 10^n for n in [0, 78] (matches periphery scaling loop). */
const POW10: bigint[] = (() => {
  const t: bigint[] = [1n]
  for (let i = 1; i <= 78; i++) {
    t[i] = t[i - 1]! * 10n
  }
  return t
})()

function adjustForDecimalPrecision(
  sqrtRatioX96: bigint,
  baseTokenDecimals: number,
  quoteTokenDecimals: number
): bigint {
  const difference = absDiffUint(baseTokenDecimals, quoteTokenDecimals)
  if (difference > 0n && difference <= 18n) {
    const d = Number(difference)
    if (baseTokenDecimals > quoteTokenDecimals) {
      let adj = sqrtRatioX96 * POW10[Math.floor(d / 2)]!
      if (d % 2 === 1) {
        adj = mulDiv(adj, SQRT10_X128, 1n << 128n)
      }
      return adj
    } else {
      let adj = sqrtRatioX96 / POW10[Math.floor(d / 2)]!
      if (d % 2 === 1) {
        adj = mulDiv(adj, 1n << 128n, SQRT10_X128)
      }
      return adj
    }
  }
  return sqrtRatioX96
}

function sigfigsRounded(value: bigint, digits: number): { sigfigs: bigint; extraDigit: boolean } {
  let v = value
  let extraDigit = false
  if (digits > 5) {
    v = v / POW10[digits - 5]!
  }
  const roundUp = v % 10n > 4n
  v = v / 10n
  if (roundUp) {
    v = v + 1n
  }
  if (v === 100000n) {
    v = v / 10n
    extraDigit = true
  }
  return { sigfigs: v, extraDigit }
}

type DecimalStringParams = {
  sigfigs: bigint
  bufferLength: number
  sigfigIndex: number
  decimalIndex: number
  zerosStartIndex: number
  zerosEndIndex: number
  isLessThanOne: boolean
  isPercent: boolean
}

function generateDecimalString(params: DecimalStringParams): string {
  const buffer = new Array<string>(params.bufferLength).fill('\0')
  if (params.isPercent) {
    buffer[buffer.length - 1] = '%'
  }
  if (params.isLessThanOne) {
    buffer[0] = '0'
    buffer[1] = '.'
  }
  for (let z = params.zerosStartIndex; z <= params.zerosEndIndex; z++) {
    buffer[z] = '0'
  }
  let sig = params.sigfigs
  let idx = params.sigfigIndex
  while (sig > 0n) {
    if (params.decimalIndex > 0 && idx === params.decimalIndex) {
      buffer[idx] = '.'
      idx--
    }
    buffer[idx] = String(Number(sig % 10n))
    sig = sig / 10n
    idx--
  }
  return buffer.join('')
}

/**
 * TypeScript port of `NFTDescriptor.fixedPointToDecimalString` (Uniswap V3 periphery).
 * Use this when UI copy should match on-chain position NFT `name` / `tokenURI` price strings (5 sig figs, decimal layout).
 *
 * @param sqrtRatioX96 Q64.96 sqrt price (`TickMath.getSqrtRatioAtTick` or pool slot0)
 * @param baseTokenDecimals base token decimals (token0 in NFT params when not flipped)
 * @param quoteTokenDecimals quote token decimals (token1 in NFT params when not flipped)
 */
export function fixedPointToDecimalStringLikeNftDescriptor(
  sqrtRatioX96: JSBI,
  baseTokenDecimals: number,
  quoteTokenDecimals: number
): string {
  let adj = adjustForDecimalPrecision(jsbiToBigInt(sqrtRatioX96), baseTokenDecimals, quoteTokenDecimals)

  let k = 64
  let vSquare = 0n
  while (true) {
    vSquare = mulDiv(adj, adj, 1n << BigInt(k))
    if (vSquare !== 0n || k === 0) {
      break
    }
    k--
  }
  if (vSquare === 0n) {
    return '0.00000'
  }
  const denomPow = 192 - k

  const priceBelow1 = adj < 1n << 96n
  let value = 0n
  let leadingZeroTarget = 43

  if (priceBelow1) {
    for (let scalePow = 44; scalePow <= 78; scalePow++) {
      value = mulDiv(vSquare, POW10[scalePow]!, 1n << BigInt(denomPow))
      if (value !== 0n) {
        leadingZeroTarget = scalePow - 1
        break
      }
    }
    if (value === 0n) {
      return '0.00000'
    }
  } else {
    value = mulDiv(vSquare, POW10[5]!, 1n << BigInt(denomPow))
  }

  let temp = value
  let digits = 0
  while (temp > 0n) {
    digits++
    temp = temp / 10n
  }
  if (digits === 0) {
    return '0.00000'
  }
  digits = digits - 1

  let { sigfigs, extraDigit } = sigfigsRounded(value, digits)
  if (extraDigit) {
    digits++
  }

  if (priceBelow1) {
    const leadingZeros =
      BigInt(digits) >= BigInt(leadingZeroTarget) ? 0n : BigInt(leadingZeroTarget) - BigInt(digits)
    let st = sigfigs
    let sigfigDigits = 0
    while (st > 0n) {
      sigfigDigits++
      st = st / 10n
    }
    if (sigfigDigits === 0) {
      sigfigDigits = 1
    }
    const bufferLength = 2 + Number(leadingZeros) + sigfigDigits
    const params: DecimalStringParams = {
      sigfigs,
      bufferLength,
      sigfigIndex: bufferLength - 1,
      decimalIndex: 0,
      zerosStartIndex: 2,
      zerosEndIndex: leadingZeros > 0n ? Number(leadingZeros) + 1 : 1,
      isLessThanOne: true,
      isPercent: false,
    }
    return generateDecimalString(params)
  }

  if (digits >= 9) {
    const params: DecimalStringParams = {
      sigfigs,
      bufferLength: digits - 4,
      sigfigIndex: 4,
      decimalIndex: 0,
      zerosStartIndex: 5,
      zerosEndIndex: digits - 4 - 1,
      isLessThanOne: false,
      isPercent: false,
    }
    return generateDecimalString(params)
  }

  const params: DecimalStringParams = {
    sigfigs,
    bufferLength: 6,
    sigfigIndex: 5,
    decimalIndex: digits - 5 + 1,
    zerosStartIndex: 0,
    zerosEndIndex: 0,
    isLessThanOne: false,
    isPercent: false,
  }
  return generateDecimalString(params)
}

/**
 * TypeScript port of `NFTDescriptor.tickToDecimalString` (MIN/MAX, optional flipped sqrt).
 */
export function tickToDecimalStringLikeNftDescriptor(
  tick: number,
  tickSpacing: number,
  baseTokenDecimals: number,
  quoteTokenDecimals: number,
  flipRatio: boolean
): string {
  // Match Solidity `(TickMath.MIN_TICK / tickSpacing) * tickSpacing` (signed trunc toward zero).
  const minAligned = Math.trunc(TickMath.MIN_TICK / tickSpacing) * tickSpacing
  const maxAligned = Math.trunc(TickMath.MAX_TICK / tickSpacing) * tickSpacing
  if (tick === minAligned) {
    return !flipRatio ? 'MIN' : 'MAX'
  }
  if (tick === maxAligned) {
    return !flipRatio ? 'MAX' : 'MIN'
  }
  let sqrt = jsbiToBigInt(TickMath.getSqrtRatioAtTick(tick))
  if (flipRatio) {
    sqrt = BigInt.asUintN(160, (1n << 192n) / sqrt)
  }
  return fixedPointToDecimalStringLikeNftDescriptor(JSBI.BigInt(sqrt.toString()), baseTokenDecimals, quoteTokenDecimals)
}
