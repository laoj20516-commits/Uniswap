import { SignerWithAddress } from '@nomiclabs/hardhat-ethers/signers'
import { ethers } from 'hardhat'

import { ADDRESS_ZERO } from '@laotl5342/v3-sdk'
import { BigNumber, BigNumberish } from 'ethers'
import {
  PoolManager,
  PoolManager__factory,
  PositionManager,
  PositionManager__factory,
  type PoolKeyStruct,
} from '../../typechain'
import { MAX_UINT128, MAX_UINT160, ZERO_ADDRESS } from './constants'
import { expandTo18DecimalsBN } from './helpers'
import { DAI, USDC, WETH } from './mainnetForkHelpers'
import { Actions, V4Planner } from './v4Planner'

/**
 * Non-standard fee so initialize creates isolated pools on the **mainnet**
 * PoolManager without colliding with production fee tiers (100/500/3000/10000).
 * Keep fee low so test slippage buffers (~1%) remain meaningful.
 */
const UR_TEST_FEE = 2_500
const UR_TEST_TICK_SPACING = 10

export type V4TestPoolConfig = {
  poolKey: PoolKeyStruct
  price: BigNumber
  tickLower: number
  tickUpper: number
}

/** Path key shape used by V4Planner multi-hop encoding (matches Actions.SWAP_* PathKey). */
export type V4PathKey = {
  intermediateCurrency: string
  fee: BigNumberish
  tickSpacing: BigNumberish
  hooks: string
  hookData: string
}

const USDC_WETH_PRICE = BigNumber.from('1282621508889261311518273674430423')
const USDC_WETH_TICK_LOWER = 193800
const USDC_WETH_TICK_UPPER = 193900
export const USDC_WETH: V4TestPoolConfig = {
  poolKey: {
    currency0: USDC.address,
    currency1: WETH.address,
    fee: UR_TEST_FEE,
    tickSpacing: UR_TEST_TICK_SPACING,
    hooks: ZERO_ADDRESS,
  },
  price: USDC_WETH_PRICE,
  tickLower: USDC_WETH_TICK_LOWER,
  tickUpper: USDC_WETH_TICK_UPPER,
}

const DAI_USDC_PRICE = BigNumber.from('79227835492130174795940')
const DAI_USDC_TICK_LOWER = -276330
const DAI_USDC_TICK_UPPER = -276320
export const DAI_USDC: V4TestPoolConfig = {
  poolKey: {
    currency0: DAI.address,
    currency1: USDC.address,
    fee: UR_TEST_FEE,
    tickSpacing: UR_TEST_TICK_SPACING,
    hooks: ZERO_ADDRESS,
  },
  price: DAI_USDC_PRICE,
  tickLower: DAI_USDC_TICK_LOWER,
  tickUpper: DAI_USDC_TICK_UPPER,
}

const ETH_USDC_PRICE = BigNumber.from('4899712312116710985145008')
const ETH_USDC_TICK_UPPER = -193620
const ETH_USDC_TICK_LOWER = -194040
export const ETH_USDC: V4TestPoolConfig = {
  poolKey: {
    currency0: ZERO_ADDRESS,
    currency1: USDC.address,
    fee: UR_TEST_FEE,
    tickSpacing: UR_TEST_TICK_SPACING,
    hooks: ZERO_ADDRESS,
  },
  price: ETH_USDC_PRICE,
  tickLower: ETH_USDC_TICK_LOWER,
  tickUpper: ETH_USDC_TICK_UPPER,
}

export async function deployV4PositionManager(
  v4PoolManager: string,
  permit2: string,
  v4PositionDescriptor: string,
  weth: string
): Promise<PositionManager> {
  const [signer] = await ethers.getSigners()
  return new PositionManager__factory(signer).deploy(v4PoolManager, permit2, 50000, v4PositionDescriptor, weth)
}

export async function deployV4PoolManager(owner: string): Promise<PoolManager> {
  const [signer] = await ethers.getSigners()
  return new PoolManager__factory(signer).deploy(owner)
}

export async function initializeV4Pool(
  poolManager: PoolManager,
  poolKey: PoolKeyStruct,
  sqrtPrice: BigNumber
): Promise<void> {
  try {
    await poolManager.initialize(poolKey, sqrtPrice.toString())
  } catch {
    // Pool already exists on the mainnet fork — keep production state and continue.
  }
}

export async function addLiquidityToV4Pool(
  positionManager: PositionManager,
  pool: V4TestPoolConfig,
  liquidity: string,
  owner: SignerWithAddress
): Promise<void> {
  const v4Planner: V4Planner = new V4Planner()
  v4Planner.addAction(Actions.MINT_POSITION, [
    pool.poolKey,
    pool.tickLower,
    pool.tickUpper,
    liquidity,
    MAX_UINT128,
    MAX_UINT128,
    owner.address,
    '0x',
  ])
  v4Planner.addAction(Actions.CLOSE_CURRENCY, [pool.poolKey.currency0])
  v4Planner.addAction(Actions.CLOSE_CURRENCY, [pool.poolKey.currency1])

  let value: BigNumberish
  if (pool.poolKey.currency0 == ADDRESS_ZERO) {
    value = expandTo18DecimalsBN(85)
    v4Planner.addAction(Actions.SWEEP, [ADDRESS_ZERO, owner.address])
  } else {
    value = 0
  }

  await positionManager.connect(owner).modifyLiquidities(v4Planner.finalize(), MAX_UINT160, { value })
}

export const encodeMultihopExactInPath = (poolKeys: PoolKeyStruct[], currencyIn: string): V4PathKey[] => {
  const pathKeys: V4PathKey[] = []
  let currentCurrency = currencyIn
  for (let i = 0; i < poolKeys.length; i++) {
    const currencyOut = currentCurrency == poolKeys[i].currency0 ? poolKeys[i].currency1 : poolKeys[i].currency0
    pathKeys.push({
      intermediateCurrency: currencyOut,
      fee: poolKeys[i].fee,
      tickSpacing: poolKeys[i].tickSpacing,
      hooks: poolKeys[i].hooks,
      hookData: '0x',
    })
    currentCurrency = currencyOut
  }
  return pathKeys
}

export const encodeMultihopExactOutPath = (poolKeys: PoolKeyStruct[], currencyOut: string): V4PathKey[] => {
  const pathKeys: V4PathKey[] = []
  let currentCurrency = currencyOut
  for (let i = poolKeys.length; i > 0; i--) {
    const currencyIn =
      currentCurrency == poolKeys[i - 1].currency0 ? poolKeys[i - 1].currency1 : poolKeys[i - 1].currency0
    pathKeys.unshift({
      intermediateCurrency: currencyIn,
      fee: poolKeys[i - 1].fee,
      tickSpacing: poolKeys[i - 1].tickSpacing,
      hooks: poolKeys[i - 1].hooks,
      hookData: '0x',
    })
    currentCurrency = currencyIn
  }
  return pathKeys
}
