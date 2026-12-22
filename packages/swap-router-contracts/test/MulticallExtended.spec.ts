import { ZeroHash } from 'ethers'
import { ethers } from 'hardhat'
import type { TestMulticallExtended } from '../typechain-types'
import { asDeployedContract } from './shared/asDeployedContract'
import { expect } from './shared/expect'

describe('MulticallExtended', async () => {
  let multicall: TestMulticallExtended

  beforeEach('create multicall', async () => {
    const multicallTestFactory = await ethers.getContractFactory('TestMulticallExtended')
    multicall = asDeployedContract<TestMulticallExtended>(await multicallTestFactory.deploy())
  })

  it('fails deadline check', async () => {
    await multicall.setTime(1)
    await expect(
      multicall['multicall(uint256,bytes[])'](0, [
        multicall.interface.encodeFunctionData('functionThatReturnsTuple', ['1', '2']),
      ])
    ).to.be.revertedWith('Transaction too old')
  })

  it('passes deadline check', async () => {
    const [data] = await multicall['multicall(uint256,bytes[])'].staticCall(0, [
      multicall.interface.encodeFunctionData('functionThatReturnsTuple', ['1', '2']),
    ])
    const {
      tuple: { a, b },
    } = multicall.interface.decodeFunctionResult('functionThatReturnsTuple', data)
    expect(b).to.eq(1)
    expect(a).to.eq(2)
  })

  it('fails previousBlockhash check', async () => {
    await expect(
      multicall['multicall(bytes32,bytes[])'](ZeroHash, [
        multicall.interface.encodeFunctionData('functionThatReturnsTuple', ['1', '2']),
      ])
    ).to.be.revertedWith('Blockhash')
  })

  it('passes previousBlockhash check', async () => {
    const block = await ethers.provider.getBlock('latest')
    if (!block?.hash) {
      throw new Error('missing block hash')
    }
    await expect(
      multicall['multicall(bytes32,bytes[])'](block.hash, [
        multicall.interface.encodeFunctionData('functionThatReturnsTuple', ['1', '2']),
      ])
    ).to.not.be.reverted
  })
})
