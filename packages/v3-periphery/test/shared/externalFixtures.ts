import {
  abi as FACTORY_ABI,
  bytecode as FACTORY_BYTECODE,
} from '@laotl5342/v3-core/artifacts/contracts/UniswapV3Factory.sol/UniswapV3Factory.json'
import { abi as FACTORY_V2_ABI, bytecode as FACTORY_V2_BYTECODE } from '@uniswap/v2-core/build/UniswapV2Factory.json'
import { ContractFactory, constants } from 'ethers'
import { ethers } from 'hardhat'
import type { IUniswapV3Factory } from '@laotl5342/v3-core/typechain'
import type { IWETH9, MockTimeSwapRouter } from '../../typechain'

import WETH9 from '../contracts/WETH9.json'
import { Contract } from '@ethersproject/contracts'
import type { Fixture } from './fixtureTypes'

const wethFixture: Fixture<{ weth9: IWETH9 }> = async () => {
  const [wallet] = await ethers.getSigners()
  const factory = new ContractFactory(WETH9.abi, WETH9.bytecode, wallet)
  const weth9 = (await factory.deploy()) as IWETH9
  return { weth9 }
}

export const v2FactoryFixture: Fixture<{ factory: Contract }> = async () => {
  const [wallet] = await ethers.getSigners()
  const factory = new ContractFactory(FACTORY_V2_ABI, FACTORY_V2_BYTECODE, wallet)
  const deployed = await factory.deploy(constants.AddressZero)
  return { factory: deployed as Contract }
}

const v3CoreFactoryFixture: Fixture<IUniswapV3Factory> = async () => {
  const [wallet] = await ethers.getSigners()
  const factory = new ContractFactory(FACTORY_ABI, FACTORY_BYTECODE, wallet)
  return (await factory.deploy()) as IUniswapV3Factory
}

export const v3RouterFixture: Fixture<{
  weth9: IWETH9
  factory: IUniswapV3Factory
  router: MockTimeSwapRouter
}> = async () => {
  const { weth9 } = await wethFixture()
  const factory = await v3CoreFactoryFixture()

  const router = (await (await ethers.getContractFactory('MockTimeSwapRouter')).deploy(
    factory.address,
    weth9.address
  )) as MockTimeSwapRouter

  return { factory, weth9, router }
}
