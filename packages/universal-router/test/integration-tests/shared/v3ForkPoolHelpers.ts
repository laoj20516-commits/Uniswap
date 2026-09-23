import { Token } from '@laotl5342/sdk-core'
import { FeeAmount, nearestUsableTick, Pool, TICK_SPACINGS, TickMath } from '@laotl5342/v3-sdk'
import { SignerWithAddress } from '@nomiclabs/hardhat-ethers/signers'
import { ethers } from 'hardhat'
import JSBI from 'jsbi'
import { getFeeTier } from './swapRouter02Helpers'

const V3_POOL_ABI = [
  'function slot0() external view returns (uint160 sqrtPriceX96, int24 tick, uint16 observationIndex, uint16 observationCardinality, uint16 observationCardinalityNext, uint8 feeProtocol, bool unlocked)',
  'function liquidity() external view returns (uint128)',
]

/**
 * Build a v3-sdk `Pool` from on-chain state at the current fork block.
 * Uses the same tick-list shape as `swapRouter02Helpers.makePool` (MIN/MAX ticks) so
 * `Trade.fromRoute` can simulate without a full tick bitmap fetch.
 */
export async function makeV3PoolFromFork(
  signer: SignerWithAddress,
  tokenA: Token,
  tokenB: Token,
  fee?: FeeAmount
): Promise<Pool> {
  const feeTier = fee ?? getFeeTier(tokenA.address, tokenB.address)
  const poolAddress = Pool.getAddress(tokenA, tokenB, feeTier)
  const poolContract = new ethers.Contract(poolAddress, V3_POOL_ABI, signer)
  const slot0 = await poolContract.slot0()
  const liquidity = await poolContract.liquidity()
  const sqrtRatioX96 = slot0.sqrtPriceX96
  const tickCurrent = slot0.tick
  const liquidityJs = liquidity.toString()

  const [token0, token1] = tokenA.sortsBefore(tokenB) ? [tokenA, tokenB] : [tokenB, tokenA]

  const liquidityNetMax = JSBI.multiply(JSBI.BigInt(liquidityJs), JSBI.BigInt(-1))

  return new Pool(token0, token1, feeTier, sqrtRatioX96, liquidityJs, tickCurrent, [
    {
      index: nearestUsableTick(TickMath.MIN_TICK, TICK_SPACINGS[feeTier]),
      liquidityNet: liquidityJs,
      liquidityGross: liquidityJs,
    },
    {
      index: nearestUsableTick(TickMath.MAX_TICK, TICK_SPACINGS[feeTier]),
      liquidityNet: liquidityNetMax,
      liquidityGross: liquidityJs,
    },
  ])
}
