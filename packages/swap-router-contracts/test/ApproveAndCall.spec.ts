import { loadFixture } from '@nomicfoundation/hardhat-network-helpers'
import { MaxUint256, type Contract, type ContractTransactionResponse } from 'ethers'
import { ethers } from 'hardhat'
import { MockTimeSwapRouter02, TestERC20 } from '../typechain-types'
import completeFixture from './shared/completeFixture'
import { ADDRESS_THIS, FeeAmount, TICK_SPACINGS } from './shared/constants'
import { encodePriceSqrt } from './shared/encodePriceSqrt'
import { expect } from './shared/expect'
import { encodePath } from './shared/path'
import { encodeRouterCommand } from './shared/encodeRouterCommand'
import { getMaxTick, getMinTick } from './shared/ticks'

enum ApprovalType {
  NOT_REQUIRED,
  MAX,
  MAX_MINUS_ONE,
  ZERO_THEN_MAX,
  ZERO_THEN_MAX_MINUS_ONE,
}

describe('ApproveAndCall', function () {
  this.timeout(40000)
  let wallet: Awaited<ReturnType<typeof ethers.getSigners>>[0]
  let trader: Awaited<ReturnType<typeof ethers.getSigners>>[0]

  async function swapRouterFixture() {
    const { factory, router, tokens, nft } = await completeFixture()

    for (const token of tokens) {
      await token.approve(await nft.getAddress(), MaxUint256)
    }

    return {
      factory,
      router,
      tokens,
      nft,
    }
  }

  let factory: Contract
  let router: MockTimeSwapRouter02
  let nft: Contract
  let tokens: [TestERC20, TestERC20, TestERC20]

  function encodeSweepToken(token: string, amount: number) {
    return encodeRouterCommand(router, 'sweepToken(address,uint256)', [token, amount])
  }

  before(async () => {
    ;[wallet, trader] = await ethers.getSigners()
  })

  beforeEach('load fixture', async () => {
    ;({ factory, router, tokens, nft } = await loadFixture(swapRouterFixture))
  })

  describe('swap and add', () => {
    async function createPool(tokenAddressA: string, tokenAddressB: string) {
      if (tokenAddressA.toLowerCase() > tokenAddressB.toLowerCase())
        [tokenAddressA, tokenAddressB] = [tokenAddressB, tokenAddressA]

      await nft.createAndInitializePoolIfNecessary(
        tokenAddressA,
        tokenAddressB,
        FeeAmount.MEDIUM,
        encodePriceSqrt(1, 1)
      )

      const liquidityParams = {
        token0: tokenAddressA,
        token1: tokenAddressB,
        fee: FeeAmount.MEDIUM,
        tickLower: getMinTick(TICK_SPACINGS[FeeAmount.MEDIUM]),
        tickUpper: getMaxTick(TICK_SPACINGS[FeeAmount.MEDIUM]),
        recipient: await wallet.getAddress(),
        amount0Desired: 1000000,
        amount1Desired: 1000000,
        amount0Min: 0,
        amount1Min: 0,
        deadline: 2 ** 32,
      }

      return nft.mint(liquidityParams)
    }

    describe('approvals', () => {
      it('#approveMax', async () => {
        let approvalType = await router.getApprovalType.staticCall(await tokens[0].getAddress(), 123)
        expect(approvalType).to.be.eq(ApprovalType.MAX)

        await router.approveMax(await tokens[0].getAddress())

        approvalType = await router.getApprovalType.staticCall(await tokens[0].getAddress(), 123)
        expect(approvalType).to.be.eq(ApprovalType.NOT_REQUIRED)
      })

      it('#approveMax', async () => {
        await router.approveMax(await tokens[0].getAddress())
      })

      it('#approveMaxMinusOne', async () => {
        await router.approveMaxMinusOne(await tokens[0].getAddress())
      })

      describe('#approveZeroThenMax', async () => {
        it('from 0', async () => {
          await router.approveZeroThenMax(await tokens[0].getAddress())
        })
        it('from max', async () => {
          await router.approveMax(await tokens[0].getAddress())
          await router.approveZeroThenMax(await tokens[0].getAddress())
        })
      })

      describe('#approveZeroThenMax', async () => {
        it('from 0', async () => {
          await router.approveZeroThenMaxMinusOne(await tokens[0].getAddress())
        })
        it('from max', async () => {
          await router.approveMax(await tokens[0].getAddress())
          await router.approveZeroThenMaxMinusOne(await tokens[0].getAddress())
        })
      })
    })

    it('#mint and #increaseLiquidity', async () => {
      await createPool(await tokens[0].getAddress(), await tokens[1].getAddress())
      const pool = await factory.getPool(
        await tokens[0].getAddress(),
        await tokens[1].getAddress(),
        FeeAmount.MEDIUM
      )

      // approve in advance
      await router.approveMax(await tokens[0].getAddress())
      await router.approveMax(await tokens[1].getAddress())

      // send dummy amount of tokens to the pair in advance
      const amount = 1000
      await tokens[0].transfer(await router.getAddress(), amount)
      await tokens[1].transfer(await router.getAddress(), amount)
      expect(Number(await tokens[0].balanceOf(await router.getAddress()))).to.be.eq(amount)
      expect(Number(await tokens[1].balanceOf(await router.getAddress()))).to.be.eq(amount)

      let poolBalance0Before = await tokens[0].balanceOf(pool)
      let poolBalance1Before = await tokens[1].balanceOf(pool)

      // perform the mint
      await router.mint({
        token0: await tokens[0].getAddress(),
        token1: await tokens[1].getAddress(),
        fee: FeeAmount.MEDIUM,
        tickLower: getMinTick(TICK_SPACINGS[FeeAmount.MEDIUM]),
        tickUpper: getMaxTick(TICK_SPACINGS[FeeAmount.MEDIUM]),
        recipient: await trader.getAddress(),
        amount0Min: 0,
        amount1Min: 0,
      })

      expect(Number(await tokens[0].balanceOf(await router.getAddress()))).to.be.eq(0)
      expect(Number(await tokens[1].balanceOf(await router.getAddress()))).to.be.eq(0)
      expect(Number(await tokens[0].balanceOf(pool))).to.be.eq(Number(poolBalance0Before) + amount)
      expect(Number(await tokens[1].balanceOf(pool))).to.be.eq(Number(poolBalance1Before) + amount)

      expect(Number(await nft.balanceOf(await trader.getAddress()))).to.be.eq(1)

      // send more tokens
      await tokens[0].transfer(await router.getAddress(), amount)
      await tokens[1].transfer(await router.getAddress(), amount)

      // perform the increaseLiquidity
      await router.increaseLiquidity({
        token0: await tokens[0].getAddress(),
        token1: await tokens[1].getAddress(),
        tokenId: 2,
        amount0Min: 0,
        amount1Min: 0,
      })

      expect(Number(await tokens[0].balanceOf(await router.getAddress()))).to.be.eq(0)
      expect(Number(await tokens[1].balanceOf(await router.getAddress()))).to.be.eq(0)
      expect(Number(await tokens[0].balanceOf(pool))).to.eq(Number(poolBalance0Before) + amount * 2)
      expect(Number(await tokens[1].balanceOf(pool))).to.eq(Number(poolBalance1Before) + amount * 2)

      expect(Number(await nft.balanceOf(await trader.getAddress()))).to.be.eq(1)
    })

    describe('single-asset add', () => {
      beforeEach('create 0-1 pool', async () => {
        await createPool(await tokens[0].getAddress(), await tokens[1].getAddress())
      })

      async function singleAssetAddExactInput(
        tokenIn: string,
        tokenOut: string,
        amountIn: number,
        amountOutMinimum: number
      ): Promise<ContractTransactionResponse> {
        // encode the exact input swap
        const params = {
          path: encodePath([tokenIn, tokenOut], [FeeAmount.MEDIUM]),
          recipient: ADDRESS_THIS, // have to send to the router, as it will be adding liquidity for the caller
          amountIn,
          amountOutMinimum,
        }
        // ensure that the swap fails if the limit is any tighter
        const amountOut = await router.connect(trader).exactInput.staticCall(params)
        expect(Number(amountOut)).to.be.eq(amountOutMinimum)
        const data = [router.interface.encodeFunctionData('exactInput', [params])]

        // encode the pull (we take the same as the amountOutMinimum, assuming a 50/50 range)
        data.push(router.interface.encodeFunctionData('pull', [tokenIn, amountOutMinimum]))

        // encode the approves
        data.push(router.interface.encodeFunctionData('approveMax', [tokenIn]))
        data.push(router.interface.encodeFunctionData('approveMax', [tokenOut]))

        // encode the add liquidity
        const [token0, token1] =
          tokenIn.toLowerCase() < tokenOut.toLowerCase() ? [tokenIn, tokenOut] : [tokenOut, tokenIn]
        const liquidityParams = {
          token0,
          token1,
          fee: FeeAmount.MEDIUM,
          tickLower: getMinTick(TICK_SPACINGS[FeeAmount.MEDIUM]),
          tickUpper: getMaxTick(TICK_SPACINGS[FeeAmount.MEDIUM]),
          recipient: await trader.getAddress(),
          amount0Desired: amountOutMinimum,
          amount1Desired: amountOutMinimum,
          amount0Min: 0,
          amount1Min: 0,
          deadline: 2 ** 32,
        }
        data.push(
          router.interface.encodeFunctionData('callPositionManager', [
            nft.interface.encodeFunctionData('mint', [liquidityParams]),
          ])
        )

        // encode the sweeps
        data.push(encodeSweepToken(tokenIn, 0))
        data.push(encodeSweepToken(tokenOut, 0))

        return router.connect(trader)['multicall(bytes[])'](data)
      }

      it('0 -> 1', async () => {
        const amountIn = 1000
        const amountOutMinimum = 996

        // prep for the swap + add by sending tokens
        await tokens[0].transfer(await trader.getAddress(), amountIn + amountOutMinimum)
        await tokens[0].connect(trader).approve(await router.getAddress(), amountIn + amountOutMinimum)

        const traderToken0BalanceBefore = await tokens[0].balanceOf(await trader.getAddress())
        const traderToken1BalanceBefore = await tokens[1].balanceOf(await trader.getAddress())
        expect(Number(traderToken0BalanceBefore)).to.be.eq(amountIn + amountOutMinimum)
        expect(Number(traderToken1BalanceBefore)).to.be.eq(0)

        const traderNFTBalanceBefore = await nft.balanceOf(await trader.getAddress())
        expect(Number(traderNFTBalanceBefore)).to.be.eq(0)

        await singleAssetAddExactInput(
          await tokens[0].getAddress(),
          await tokens[1].getAddress(),
          amountIn,
          amountOutMinimum
        )

        const traderToken0BalanceAfter = await tokens[0].balanceOf(await trader.getAddress())
        const traderToken1BalanceAfter = await tokens[1].balanceOf(await trader.getAddress())
        expect(Number(traderToken0BalanceAfter)).to.be.eq(0)
        expect(Number(traderToken1BalanceAfter)).to.be.eq(1) // dust

        const traderNFTBalanceAfter = await nft.balanceOf(await trader.getAddress())
        expect(Number(traderNFTBalanceAfter)).to.be.eq(1)
      })
    })

    describe('any-asset add', () => {
      beforeEach('create 0-1, 0-2, and 1-2 pools pools', async () => {
        await createPool(await tokens[0].getAddress(), await tokens[1].getAddress())
        await createPool(await tokens[0].getAddress(), await tokens[2].getAddress())
        await createPool(await tokens[1].getAddress(), await tokens[2].getAddress())
      })

      async function anyAssetAddExactInput(
        tokenStart: string,
        tokenA: string,
        tokenB: string,
        amountIn: number,
        amountOutMinimum: number
      ): Promise<ContractTransactionResponse> {
        // encode the exact input swaps
        let params = {
          path: encodePath([tokenStart, tokenA], [FeeAmount.MEDIUM]),
          recipient: ADDRESS_THIS, // have to send to the router, as it will be adding liquidity for the caller
          amountIn,
          amountOutMinimum,
        }
        // ensure that the swap fails if the limit is any tighter
        let amountOut = await router.connect(trader).exactInput.staticCall(params)
        expect(Number(amountOut)).to.be.eq(amountOutMinimum)
        let data = [router.interface.encodeFunctionData('exactInput', [params])]

        // encode the exact input swaps
        params = {
          path: encodePath([tokenStart, tokenB], [FeeAmount.MEDIUM]),
          recipient: ADDRESS_THIS, // have to send to the router, as it will be adding liquidity for the caller
          amountIn,
          amountOutMinimum,
        }
        // ensure that the swap fails if the limit is any tighter
        amountOut = await router.connect(trader).exactInput.staticCall(params)
        expect(Number(amountOut)).to.be.eq(amountOutMinimum)
        data.push(router.interface.encodeFunctionData('exactInput', [params]))

        // encode the approves
        data.push(router.interface.encodeFunctionData('approveMax', [tokenA]))
        data.push(router.interface.encodeFunctionData('approveMax', [tokenB]))

        // encode the add liquidity
        const [token0, token1] = tokenA.toLowerCase() < tokenB.toLowerCase() ? [tokenA, tokenB] : [tokenB, tokenA]
        const liquidityParams = {
          token0,
          token1,
          fee: FeeAmount.MEDIUM,
          tickLower: getMinTick(TICK_SPACINGS[FeeAmount.MEDIUM]),
          tickUpper: getMaxTick(TICK_SPACINGS[FeeAmount.MEDIUM]),
          recipient: await trader.getAddress(),
          amount0Desired: amountOutMinimum,
          amount1Desired: amountOutMinimum,
          amount0Min: 0,
          amount1Min: 0,
          deadline: 2 ** 32,
        }
        data.push(
          router.interface.encodeFunctionData('callPositionManager', [
            nft.interface.encodeFunctionData('mint', [liquidityParams]),
          ])
        )

        // encode the sweeps
        data.push(encodeSweepToken(tokenA, 0))
        data.push(encodeSweepToken(tokenB, 0))

        return router.connect(trader)['multicall(bytes[])'](data)
      }

      it('0 -> 1 and 0 -> 2', async () => {
        const amountIn = 1000
        const amountOutMinimum = 996

        // prep for the swap + add by sending tokens
        await tokens[0].transfer(await trader.getAddress(), amountIn * 2)
        await tokens[0].connect(trader).approve(await router.getAddress(), amountIn * 2)

        const traderToken0BalanceBefore = await tokens[0].balanceOf(await trader.getAddress())
        const traderToken1BalanceBefore = await tokens[1].balanceOf(await trader.getAddress())
        const traderToken2BalanceBefore = await tokens[2].balanceOf(await trader.getAddress())
        expect(Number(traderToken0BalanceBefore)).to.be.eq(amountIn * 2)
        expect(Number(traderToken1BalanceBefore)).to.be.eq(0)
        expect(Number(traderToken2BalanceBefore)).to.be.eq(0)

        const traderNFTBalanceBefore = await nft.balanceOf(await trader.getAddress())
        expect(Number(traderNFTBalanceBefore)).to.be.eq(0)

        await anyAssetAddExactInput(
          await tokens[0].getAddress(),
          await tokens[1].getAddress(),
          await tokens[2].getAddress(),
          amountIn,
          amountOutMinimum
        )

        const traderToken0BalanceAfter = await tokens[0].balanceOf(await trader.getAddress())
        const traderToken1BalanceAfter = await tokens[1].balanceOf(await trader.getAddress())
        const traderToken2BalanceAfter = await tokens[2].balanceOf(await trader.getAddress())
        expect(Number(traderToken0BalanceAfter)).to.be.eq(0)
        expect(Number(traderToken1BalanceAfter)).to.be.eq(0)
        expect(Number(traderToken2BalanceAfter)).to.be.eq(0)

        const traderNFTBalanceAfter = await nft.balanceOf(await trader.getAddress())
        expect(Number(traderNFTBalanceAfter)).to.be.eq(1)
      })
    })
  })
})
