import { bytecode as PAIR_BYTECODE } from '@laotl5342/v2-core/build/UniswapV2Pair.json'
import { keccak256 } from '@ethersproject/solidity'
import { loadFixture } from '@nomicfoundation/hardhat-network-helpers'
import { MaxUint256 } from 'ethers'
import { ethers } from 'hardhat'

import { UniswapV2LibraryTest } from '../typechain'
import { asDeployedContract } from './shared/asDeployedContract'
import { expect } from './shared/expect'
import { v2FactoryFixture } from './shared/externalFixtures'

const PAIR_INIT_CODE_HASH = keccak256(['bytes'], [PAIR_BYTECODE.startsWith('0x') ? PAIR_BYTECODE : `0x${PAIR_BYTECODE}`])

describe('UniswapV2Library', () => {
  async function fixture() {
    const { factory: factoryV2 } = await v2FactoryFixture()
    const library = asDeployedContract<UniswapV2LibraryTest>(
      await (await ethers.getContractFactory('UniswapV2LibraryTest')).deploy()
    )
    await library.waitForDeployment()

    const tokenFactory = await ethers.getContractFactory('TestERC20')
    const tokenA = await tokenFactory.deploy(MaxUint256 / 2n)
    const tokenB = await tokenFactory.deploy(MaxUint256 / 2n)
    await tokenA.waitForDeployment()
    await tokenB.waitForDeployment()

    const addrA = await tokenA.getAddress()
    const addrB = await tokenB.getAddress()
    await factoryV2.createPair(addrA, addrB)

    return { factoryV2, library, addrA, addrB }
  }

  it('pairFor matches @laotl5342/v2-core factory.getPair (init code hash from pair bytecode)', async () => {
    const { factoryV2, library, addrA, addrB } = await loadFixture(fixture)
    const factoryPair = await factoryV2.getPair(addrA, addrB)
    const libraryPair = await library.pairFor(await factoryV2.getAddress(), addrA, addrB)

    expect(libraryPair).to.eq(factoryPair)
    expect(factoryPair).to.not.eq(ethers.ZeroAddress)
    expect(PAIR_INIT_CODE_HASH).to.match(/^0x[0-9a-f]{64}$/)
  })
})
