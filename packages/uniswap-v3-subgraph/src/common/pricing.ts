/* eslint-disable prefer-const */
import { BigDecimal, BigInt } from '@graphprotocol/graph-ts'

import { Bundle, Pool, Token } from '../../generated/schema'
import {
  MINIMUM_NATIVE_LOCKED,
  REFERENCE_TOKEN,
  STABLE_COINS,
  STABLE_TOKEN_POOL,
  WHITELIST_TOKENS,
} from './chain'
import { ONE_BD, ZERO_BD, ZERO_BI } from './constants'
import { exponentToBigDecimal, safeDiv } from './utils'

// @ts-ignore - u8 is an AssemblyScript type, not TypeScript
const Q192 = BigInt.fromI32(2).pow(192 as u8)

/** 将 sqrtPriceX96 转成 token0 / token1 价格 */
export function sqrtPriceX96ToTokenPrices(
  sqrtPriceX96: BigInt,
  token0: Token,
  token1: Token,
): BigDecimal[] {
  const num   = sqrtPriceX96.times(sqrtPriceX96).toBigDecimal()
  const denom = BigDecimal.fromString(Q192.toString())

  const price1 = safeDiv(
    safeDiv(num, denom).times(exponentToBigDecimal(token0.decimals)),
    exponentToBigDecimal(token1.decimals),
  )
  const price0 = safeDiv(BigDecimal.fromString('1'), price1)
  return [price0, price1]
}

/** 获取 ETH → USD 的价格（通过 USDC/WETH 稳定池） */
export function getEthPriceInUSD(): BigDecimal {
  const usdcPool = Pool.load(STABLE_TOKEN_POOL) // ← 直接用 Address

  if (usdcPool) {
    return usdcPool.token0 == REFERENCE_TOKEN
      ? usdcPool.token1Price
      : usdcPool.token0Price
  }
  return ZERO_BD
}

/** 查找某代币按 ETH 计价的价格（derivedETH） */
export function findEthPerToken(token: Token): BigDecimal {
  if (token.id == REFERENCE_TOKEN) {return ONE_BD}

  const whiteList            = token.whitelistPools
  let   largestLiquidityETH  = ZERO_BD
  let   priceSoFar           = ZERO_BD
  const bundle               = Bundle.load('1')!

  /* 稳定币直接用 USD 派生 */
  if (STABLE_COINS.includes(token.id.toHexString())) {
    priceSoFar = safeDiv(ONE_BD, bundle.ethPriceUSD)
  } else {
    for (let i = 0; i < whiteList.length; i++) {
      const pool = Pool.load(whiteList[i])
      if (!pool || pool.liquidity.le(ZERO_BI)) {continue}

      if (pool.token0 == token.id) {
        const t1 = Token.load(pool.token1)
        if (t1) {
          const ethLocked = pool.totalValueLockedToken1.times(t1.derivedETH)
          if (ethLocked.gt(largestLiquidityETH) && ethLocked.gt(MINIMUM_NATIVE_LOCKED)) {
            largestLiquidityETH = ethLocked
            priceSoFar          = pool.token1Price.times(t1.derivedETH)
          }
        }
      } else if (pool.token1 == token.id) {
        const t0 = Token.load(pool.token0)
        if (t0) {
          const ethLocked = pool.totalValueLockedToken0.times(t0.derivedETH)
          if (ethLocked.gt(largestLiquidityETH) && ethLocked.gt(MINIMUM_NATIVE_LOCKED)) {
            largestLiquidityETH = ethLocked
            priceSoFar          = pool.token0Price.times(t0.derivedETH)
          }
        }
      }
    }
  }
  return priceSoFar
}

/** 计算可计入交易量的 USD 数额（白名单判定） */
export function getTrackedAmountUSD(
  tokenAmount0: BigDecimal,
  token0: Token,
  tokenAmount1: BigDecimal,
  token1: Token,
): BigDecimal {
  const bundle   = Bundle.load('1')!
  const price0US = token0.derivedETH.times(bundle.ethPriceUSD)
  const price1US = token1.derivedETH.times(bundle.ethPriceUSD)

  const t0White = WHITELIST_TOKENS.includes(token0.id.toHexString())
  const t1White = WHITELIST_TOKENS.includes(token1.id.toHexString())

  if (t0White && t1White)
    {return tokenAmount0.times(price0US).plus(tokenAmount1.times(price1US))}

  if (t0White && !t1White)
    {return tokenAmount0.times(price0US).times(BigDecimal.fromString('2'))}

  if (!t0White && t1White)
    {return tokenAmount1.times(price1US).times(BigDecimal.fromString('2'))}

  return ZERO_BD
}
