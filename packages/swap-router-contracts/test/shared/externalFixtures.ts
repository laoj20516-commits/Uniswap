import {
  abi as FACTORY_ABI,
  bytecode as FACTORY_BYTECODE,
} from '@uniswap/v3-core/artifacts/contracts/UniswapV3Factory.sol/UniswapV3Factory.json'
import { abi as FACTORY_V2_ABI, bytecode as FACTORY_V2_BYTECODE } from '@laotl5342/v2-core/build/UniswapV2Factory.json'
import { Contract, ZeroAddress } from 'ethers'
import { ethers } from 'hardhat'
import { MockTimeSwapRouter02 } from '../../typechain'

import { asDeployedContract } from './asDeployedContract'
import type { IWETH9 } from './externalContractTypes'

import WETH9 from '../contracts/WETH9.json'
import {
  abi as NFT_POSITION_MANAGER_ABI,
  bytecode as NFT_POSITION_MANAGER_BYTECODE,
} from '@uniswap/v3-periphery/artifacts/contracts/NonfungiblePositionManager.sol/NonfungiblePositionManager.json'

export async function deployWeth9(wallet: Awaited<ReturnType<typeof ethers.getSigners>>[0]): Promise<IWETH9> {
  const factory = new ethers.ContractFactory(WETH9.abi, WETH9.bytecode, wallet)
  const weth9 = asDeployedContract<IWETH9>(await factory.deploy())
  await weth9.waitForDeployment()
  return weth9
}

export async function v2FactoryFixture(): Promise<{ factory: Contract }> {
  const [wallet] = await ethers.getSigners()
  const factory = new ethers.ContractFactory(FACTORY_V2_ABI, FACTORY_V2_BYTECODE, wallet)
  const deployed = await factory.deploy(ZeroAddress)
  await deployed.waitForDeployment()
  return { factory: deployed as Contract }
}

async function v3CoreFactoryFixture(wallet: Awaited<ReturnType<typeof ethers.getSigners>>[0]): Promise<Contract> {
  const factory = new ethers.ContractFactory(FACTORY_ABI, FACTORY_BYTECODE, wallet)
  const deployed = await factory.deploy()
  await deployed.waitForDeployment()
  return deployed as Contract
}

export async function v3RouterFixture(): Promise<{
  weth9: IWETH9
  factoryV2: Contract
  factory: Contract
  nft: Contract
  router: MockTimeSwapRouter02
}> {
  const [wallet] = await ethers.getSigners()
  const weth9 = await deployWeth9(wallet)
  const { factory: factoryV2 } = await v2FactoryFixture()
  const factory = await v3CoreFactoryFixture(wallet)

  const nftFactory = new ethers.ContractFactory(NFT_POSITION_MANAGER_ABI, NFT_POSITION_MANAGER_BYTECODE, wallet)
  const nft = (await nftFactory.deploy(
    await factory.getAddress(),
    await weth9.getAddress(),
    ZeroAddress
  )) as unknown as Contract
  await nft.waitForDeployment()

  const router = asDeployedContract<MockTimeSwapRouter02>(
    await (
      await ethers.getContractFactory('MockTimeSwapRouter02')
    ).deploy(
      await factoryV2.getAddress(),
      await factory.getAddress(),
      await nft.getAddress(),
      await weth9.getAddress()
    )
  )
  await router.waitForDeployment()

  return { weth9, factoryV2, factory, nft, router }
}
