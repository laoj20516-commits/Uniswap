import { MaxUint256, Contract } from 'ethers'
import { ethers } from 'hardhat'
import { MockTimeSwapRouter02, TestERC20 } from '../../typechain'
import { asDeployedContract } from './asDeployedContract'
import type { IWETH9 } from './externalContractTypes'
import { v3RouterFixture } from './externalFixtures'

export default async function completeFixture(): Promise<{
  weth9: IWETH9
  factoryV2: Contract
  factory: Contract
  router: MockTimeSwapRouter02
  nft: Contract
  tokens: [TestERC20, TestERC20, TestERC20]
}> {
  const { weth9, factoryV2, factory, nft, router } = await v3RouterFixture()

  const tokenFactory = await ethers.getContractFactory('TestERC20')
  const halfMax = MaxUint256 / 2n
  const [t0, t1, t2] = await Promise.all([
    tokenFactory.deploy(halfMax),
    tokenFactory.deploy(halfMax),
    tokenFactory.deploy(halfMax),
  ])
  await Promise.all([t0, t1, t2].map((t) => t.waitForDeployment()))

  const unsorted: [TestERC20, TestERC20, TestERC20] = [
    asDeployedContract<TestERC20>(t0),
    asDeployedContract<TestERC20>(t1),
    asDeployedContract<TestERC20>(t2),
  ]
  const tokens = (
    await Promise.all(
      unsorted.map(async (t) => ({ t, addr: await t.getAddress() }))
    )
  )
    .sort((a, b) => a.addr.toLowerCase().localeCompare(b.addr.toLowerCase()))
    .map(({ t }) => t) as [TestERC20, TestERC20, TestERC20]


  return {
    weth9,
    factoryV2,
    factory,
    router,
    tokens,
    nft,
  }
}
