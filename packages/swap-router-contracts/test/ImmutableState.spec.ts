import type { Contract } from 'ethers'
import { loadFixture } from '@nomicfoundation/hardhat-network-helpers'
import { ethers } from 'hardhat'

import { ImmutableStateTest } from '../typechain-types'
import { asDeployedContract } from './shared/asDeployedContract'
import { expect } from './shared/expect'
import completeFixture from './shared/completeFixture'
import { v2FactoryFixture } from './shared/externalFixtures'

describe('ImmutableState', () => {
  async function fixture() {
    const { factory: factoryV2 } = await v2FactoryFixture()
    const { nft } = await completeFixture()

    const stateFactory = await ethers.getContractFactory('ImmutableStateTest')
    const state = asDeployedContract<ImmutableStateTest>(
      await stateFactory.deploy(await factoryV2.getAddress(), await nft.getAddress())
    )
    await state.waitForDeployment()

    return {
      nft,
      factoryV2,
      state,
    }
  }

  let factoryV2: Contract
  let nft: Contract
  let state: ImmutableStateTest

  beforeEach('load fixture', async () => {
    ;({ factoryV2, nft, state } = await loadFixture(fixture))
  })

  it('bytecode size', async () => {
    expect(((await ethers.provider.getCode(await state.getAddress())).length - 2) / 2).to.matchSnapshot()
  })

  describe('#factoryV2', () => {
    it('points to v2 core factory', async () => {
      expect(await state.factoryV2()).to.eq(await factoryV2.getAddress())
    })
  })

  describe('#positionManager', () => {
    it('points to NFT', async () => {
      expect(await state.positionManager()).to.eq(await nft.getAddress())
    })
  })
})
