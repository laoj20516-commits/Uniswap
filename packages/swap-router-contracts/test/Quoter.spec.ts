import { loadFixture } from '@nomicfoundation/hardhat-network-helpers'
import { MaxUint256, type Contract } from 'ethers'
import { ethers } from 'hardhat'
import { Quoter, TestERC20 } from '../typechain-types'
import { asDeployedContract } from './shared/asDeployedContract'
import completeFixture from './shared/completeFixture'
import { FeeAmount, MaxUint128 } from './shared/constants'
import { encodePriceSqrt } from './shared/encodePriceSqrt'
import { expandTo18Decimals } from './shared/expandTo18Decimals'
import { expect } from './shared/expect'
import { encodePath } from './shared/path'
import { createPool } from './shared/quoter'

describe('Quoter', () => {
  let wallet!: Awaited<ReturnType<typeof ethers.getSigners>>[0]

  async function swapRouterFixture() {
    const [w, t] = await ethers.getSigners()
    const { weth9, factory, router, tokens, nft } = await completeFixture()

    for (const token of tokens) {
      await token.approve(await router.getAddress(), MaxUint256)
      await token.approve(await nft.getAddress(), MaxUint256)
      await token.connect(t).approve(await router.getAddress(), MaxUint256)
      await token.transfer(await t.getAddress(), expandTo18Decimals(1_000_000))
    }

    const quoterFactory = await ethers.getContractFactory('Quoter')
    const q = asDeployedContract<Quoter>(
      await quoterFactory.deploy(await factory.getAddress(), await weth9.getAddress())
    )
    await q.waitForDeployment()

    return {
      tokens,
      nft,
      quoter: q,
      wallet: w,
    }
  }

  let nft: Contract
  let tokens: [TestERC20, TestERC20, TestERC20]
  let quoter: Quoter

  // helper for getting weth and token balances
  beforeEach('load fixture', async () => {
    ;({ tokens, nft, quoter, wallet } = await loadFixture(swapRouterFixture))
  })

  describe('quotes', () => {
    beforeEach(async () => {
      await createPool(nft, wallet, await tokens[0].getAddress(), await tokens[1].getAddress())
      await createPool(nft, wallet, await tokens[1].getAddress(), await tokens[2].getAddress())
    })

    describe('#quoteExactInput', () => {
      it('0 -> 1', async () => {
        const quote = await quoter.quoteExactInput.staticCall(
          encodePath([await tokens[0].getAddress(), await tokens[1].getAddress()], [FeeAmount.MEDIUM]),
          3
        )

        expect(quote).to.eq(1)
      })

      it('1 -> 0', async () => {
        const quote = await quoter.quoteExactInput.staticCall(
          encodePath([await tokens[1].getAddress(), await tokens[0].getAddress()], [FeeAmount.MEDIUM]),
          3
        )

        expect(quote).to.eq(1)
      })

      it('0 -> 1 -> 2', async () => {
        const quote = await quoter.quoteExactInput.staticCall(
          encodePath(
            await Promise.all(tokens.map((token) => token.getAddress())),
            [FeeAmount.MEDIUM, FeeAmount.MEDIUM]
          ),
          5
        )

        expect(quote).to.eq(1)
      })

      it('2 -> 1 -> 0', async () => {
        const quote = await quoter.quoteExactInput.staticCall(
          encodePath((await Promise.all(tokens.map((token) => token.getAddress()))).reverse(), [FeeAmount.MEDIUM, FeeAmount.MEDIUM]),
          5
        )

        expect(quote).to.eq(1)
      })
    })

    describe('#quoteExactInputSingle', () => {
      it('0 -> 1', async () => {
        const quote = await quoter.quoteExactInputSingle.staticCall(
          await tokens[0].getAddress(),
          await tokens[1].getAddress(),
          FeeAmount.MEDIUM,
          MaxUint128,
          // -2%
          encodePriceSqrt(100, 102)
        )

        expect(quote).to.eq(9852)
      })

      it('1 -> 0', async () => {
        const quote = await quoter.quoteExactInputSingle.staticCall(
          await tokens[1].getAddress(),
          await tokens[0].getAddress(),
          FeeAmount.MEDIUM,
          MaxUint128,
          // +2%
          encodePriceSqrt(102, 100)
        )

        expect(quote).to.eq(9852)
      })
    })

    describe('#quoteExactOutput', () => {
      it('0 -> 1', async () => {
        const quote = await quoter.quoteExactOutput.staticCall(
          encodePath([await tokens[1].getAddress(), await tokens[0].getAddress()], [FeeAmount.MEDIUM]),
          1
        )

        expect(quote).to.eq(3)
      })

      it('1 -> 0', async () => {
        const quote = await quoter.quoteExactOutput.staticCall(
          encodePath([await tokens[0].getAddress(), await tokens[1].getAddress()], [FeeAmount.MEDIUM]),
          1
        )

        expect(quote).to.eq(3)
      })

      it('0 -> 1 -> 2', async () => {
        const quote = await quoter.quoteExactOutput.staticCall(
          encodePath((await Promise.all(tokens.map((token) => token.getAddress()))).reverse(), [FeeAmount.MEDIUM, FeeAmount.MEDIUM]),
          1
        )

        expect(quote).to.eq(5)
      })

      it('2 -> 1 -> 0', async () => {
        const quote = await quoter.quoteExactOutput.staticCall(
          encodePath(
            await Promise.all(tokens.map((token) => token.getAddress())),
            [FeeAmount.MEDIUM, FeeAmount.MEDIUM]
          ),
          1
        )

        expect(quote).to.eq(5)
      })
    })

    describe('#quoteExactOutputSingle', () => {
      it('0 -> 1', async () => {
        const quote = await quoter.quoteExactOutputSingle.staticCall(
          await tokens[0].getAddress(),
          await tokens[1].getAddress(),
          FeeAmount.MEDIUM,
          MaxUint128,
          encodePriceSqrt(100, 102)
        )

        expect(quote).to.eq(9981)
      })

      it('1 -> 0', async () => {
        const quote = await quoter.quoteExactOutputSingle.staticCall(
          await tokens[1].getAddress(),
          await tokens[0].getAddress(),
          FeeAmount.MEDIUM,
          MaxUint128,
          encodePriceSqrt(102, 100)
        )

        expect(quote).to.eq(9981)
      })
    })
  })
})
