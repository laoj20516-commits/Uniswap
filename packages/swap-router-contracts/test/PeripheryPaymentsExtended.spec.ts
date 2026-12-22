import { loadFixture } from '@nomicfoundation/hardhat-network-helpers'
import { parseEther } from 'ethers'
import { ethers } from 'hardhat'
import { MockTimeSwapRouter02 } from '../typechain'
import type { IWETH9 } from './shared/externalContractTypes'
import completeFixture from './shared/completeFixture'
import { expect } from './shared/expect'

describe('PeripheryPaymentsExtended', function () {
  async function routerFixture() {
    const { weth9, router } = await completeFixture()
    return { weth9, router }
  }

  let wallet: Awaited<ReturnType<typeof ethers.getSigners>>[0]
  let router: MockTimeSwapRouter02
  let weth9: IWETH9

  before(async () => {
    ;[wallet] = await ethers.getSigners()
  })

  beforeEach('load fixture', async () => {
    ;({ weth9, router } = await loadFixture(routerFixture))
  })

  describe('wrapETH', () => {
    it('increases router WETH9 balance by value amount', async () => {
      const value = parseEther('1')

      const weth9BalancePrev = await weth9.balanceOf(await router.getAddress())
      await router.wrapETH(value, { value })
      const weth9BalanceCurrent = await weth9.balanceOf(await router.getAddress())

      expect(weth9BalanceCurrent - weth9BalancePrev).to.equal(value)
      expect(await weth9.balanceOf(await wallet.getAddress())).to.equal(0n)
      expect(await ethers.provider.getBalance(await router.getAddress())).to.equal(0n)
    })
  })
})
