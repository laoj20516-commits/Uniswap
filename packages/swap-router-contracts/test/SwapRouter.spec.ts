import { loadFixture } from '@nomicfoundation/hardhat-network-helpers'
import { abi as PAIR_V2_ABI } from '@laotl5342/v2-core/build/UniswapV2Pair.json'
import { Contract, MaxUint256, type ContractTransactionResponse } from 'ethers'
import { ethers } from 'hardhat'
import { MockTimeSwapRouter02, TestERC20 } from '../typechain'
import type { IUniswapV2Pair, IWETH9 } from './shared/externalContractTypes'
import { asDeployedContract } from './shared/asDeployedContract'
import completeFixture from './shared/completeFixture'
import { computePoolAddress } from './shared/computePoolAddress'
import { ADDRESS_THIS, CONTRACT_BALANCE, FeeAmount, MSG_SENDER, TICK_SPACINGS } from './shared/constants'
import { encodePriceSqrt } from './shared/encodePriceSqrt'
import { encodeRouterCommand } from './shared/encodeRouterCommand'
import { expandTo18Decimals } from './shared/expandTo18Decimals'
import { expect } from './shared/expect'
import { encodePath } from './shared/path'
import { getMaxTick, getMinTick } from './shared/ticks'

describe('SwapRouter', function () {
  this.timeout(40000)
  let wallet: Awaited<ReturnType<typeof ethers.getSigners>>[0]
  let trader: Awaited<ReturnType<typeof ethers.getSigners>>[0]

  async function swapRouterFixture() {
    const [w, t] = await ethers.getSigners()
    const { weth9, factory, factoryV2, router, tokens, nft } = await completeFixture()

    for (const token of tokens) {
      await token.approve(await router.getAddress(), MaxUint256)
      await token.approve(await nft.getAddress(), MaxUint256)
      await token.connect(t).approve(await router.getAddress(), MaxUint256)
      await token.transfer(await t.getAddress(), expandTo18Decimals(1_000_000))
    }

    return {
      weth9,
      factory,
      factoryV2,
      router,
      tokens,
      nft,
      wallet: w,
      trader: t,
    }
  }

  let factory: Contract
  let factoryV2: Contract
  let weth9: IWETH9
  let router: MockTimeSwapRouter02
  let nft: Contract
  let tokens: [TestERC20, TestERC20, TestERC20]
  let getBalances: (
    who: string
  ) => Promise<{
    weth9: bigint
    token0: bigint
    token1: bigint
    token2: bigint
  }>

  async function encodeUnwrapWETH9(amount: number) {
    return encodeRouterCommand(router, 'unwrapWETH9(uint256,address)', [amount, await trader.getAddress()])
  }

  function encodeSweep(token: string, amount: number, recipient: string) {
    return encodeRouterCommand(router, 'sweepToken(address,uint256,address)', [token, amount, recipient])
  }

  before(async () => {
    ;[wallet, trader] = await ethers.getSigners()
  })

  // helper for getting weth and token balances
  beforeEach('load fixture', async () => {
    ;({ router, weth9, factory, factoryV2, tokens, nft, wallet, trader } = await loadFixture(swapRouterFixture))

    getBalances = async (who: string) => {
      const balances = await Promise.all([
        weth9.balanceOf(who),
        tokens[0].balanceOf(who),
        tokens[1].balanceOf(who),
        tokens[2].balanceOf(who),
      ])
      return {
        weth9: balances[0],
        token0: balances[1],
        token1: balances[2],
        token2: balances[3],
      }
    }
  })

  // ensure the swap router never ends up with a balance
  afterEach('load fixture', async () => {
    const balances = await getBalances(await router.getAddress())
    expect(Object.values(balances).every((b) => b === 0n)).to.be.eq(true)
    const balance = await ethers.provider.getBalance(await router.getAddress())
    expect(balance === 0n).to.be.eq(true)
  })

  it('bytecode size', async () => {
    expect(((await ethers.provider.getCode(await router.getAddress())).length - 2) / 2).to.matchSnapshot()
  })

  const liquidity = 1000000
  async function createV3Pool(tokenAddressA: string, tokenAddressB: string) {
    if (tokenAddressA.toLowerCase() > tokenAddressB.toLowerCase())
      [tokenAddressA, tokenAddressB] = [tokenAddressB, tokenAddressA]

    await nft.createAndInitializePoolIfNecessary(tokenAddressA, tokenAddressB, FeeAmount.MEDIUM, encodePriceSqrt(1, 1))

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
  describe('swaps - v3', () => {
    async function createPoolWETH9(tokenAddress: string) {
      await weth9.deposit({ value: liquidity })
      await weth9.approve(await nft.getAddress(), MaxUint256)
      return createV3Pool(await weth9.getAddress(), tokenAddress)
    }

    beforeEach('create 0-1 and 1-2 pools', async () => {
      await createV3Pool(await tokens[0].getAddress(), await tokens[1].getAddress())
      await createV3Pool(await tokens[1].getAddress(), await tokens[2].getAddress())
    })

    describe('#exactInput', () => {
      async function exactInput(
        tokens: string[],
        amountIn: number = 3,
        amountOutMinimum: number = 1
      ): Promise<ContractTransactionResponse> {
        const inputIsWETH = await weth9.getAddress() === tokens[0]
        const outputIsWETH9 = tokens[tokens.length - 1] === await weth9.getAddress()

        const value = inputIsWETH ? amountIn : 0

        const params = {
          path: encodePath(tokens, new Array(tokens.length - 1).fill(FeeAmount.MEDIUM)),
          recipient: outputIsWETH9 ? ADDRESS_THIS : MSG_SENDER,
          amountIn,
          amountOutMinimum,
        }

        const data = [router.interface.encodeFunctionData('exactInput', [params])]
        if (outputIsWETH9) {
          data.push(await encodeUnwrapWETH9(amountOutMinimum))
        }

        // ensure that the swap fails if the limit is any tighter
        const amountOut = await router.connect(trader).exactInput.staticCall(params, { value })
        expect(Number(amountOut)).to.be.eq(amountOutMinimum)

        return router.connect(trader)['multicall(bytes[])'](data, { value })
      }

      describe('single-pool', () => {
        it('0 -> 1', async () => {
          const pool = await factory.getPool(await tokens[0].getAddress(), await tokens[1].getAddress(), FeeAmount.MEDIUM)

          // get balances before
          const poolBefore = await getBalances(pool)
          const traderBefore = await getBalances(await trader.getAddress())

          await exactInput(await Promise.all(tokens.slice(0, 2).map((token) => token.getAddress())))

          // get balances after
          const poolAfter = await getBalances(pool)
          const traderAfter = await getBalances(await trader.getAddress())

          expect(traderAfter.token0).to.be.eq(traderBefore.token0 - 3n)
          expect(traderAfter.token1).to.be.eq(traderBefore.token1 + 1n)
          expect(poolAfter.token0).to.be.eq(poolBefore.token0 + 3n)
          expect(poolAfter.token1).to.be.eq(poolBefore.token1 - 1n)
        })

        it('1 -> 0', async () => {
          const pool = await factory.getPool(await tokens[1].getAddress(), await tokens[0].getAddress(), FeeAmount.MEDIUM)

          // get balances before
          const poolBefore = await getBalances(pool)
          const traderBefore = await getBalances(await trader.getAddress())

          await exactInput(
            await Promise.all(
              tokens
                .slice(0, 2)
                .reverse()
                .map((token) => token.getAddress())
            )
          )

          // get balances after
          const poolAfter = await getBalances(pool)
          const traderAfter = await getBalances(await trader.getAddress())

          expect(traderAfter.token0).to.be.eq(traderBefore.token0 + 1n)
          expect(traderAfter.token1).to.be.eq(traderBefore.token1 - 3n)
          expect(poolAfter.token0).to.be.eq(poolBefore.token0 - 1n)
          expect(poolAfter.token1).to.be.eq(poolBefore.token1 + 3n)
        })
      })

      describe('multi-pool', () => {
        it('0 -> 1 -> 2', async () => {
          const traderBefore = await getBalances(await trader.getAddress())

          await exactInput(
            await Promise.all(tokens.map((token) => token.getAddress())),
            5,
            1
          )

          const traderAfter = await getBalances(await trader.getAddress())

          expect(traderAfter.token0).to.be.eq(traderBefore.token0 - 5n)
          expect(traderAfter.token2).to.be.eq(traderBefore.token2 + 1n)
        })

        it('2 -> 1 -> 0', async () => {
          const traderBefore = await getBalances(await trader.getAddress())

          await exactInput((await Promise.all(tokens.map((token) => token.getAddress()))).reverse(), 5, 1)

          const traderAfter = await getBalances(await trader.getAddress())

          expect(traderAfter.token2).to.be.eq(traderBefore.token2 - 5n)
          expect(traderAfter.token0).to.be.eq(traderBefore.token0 + 1n)
        })

        it('events', async () => {
          await expect(
            exactInput(
              await Promise.all(tokens.map((token) => token.getAddress())),
              5,
              1
            )
          )
            .to.emit(tokens[0], 'Transfer')
            .withArgs(
              await trader.getAddress(),
              computePoolAddress(await factory.getAddress(), [await tokens[0].getAddress(), await tokens[1].getAddress()], FeeAmount.MEDIUM),
              5
            )
            .to.emit(tokens[1], 'Transfer')
            .withArgs(
              computePoolAddress(await factory.getAddress(), [await tokens[0].getAddress(), await tokens[1].getAddress()], FeeAmount.MEDIUM),
              await router.getAddress(),
              3
            )
            .to.emit(tokens[1], 'Transfer')
            .withArgs(
              await router.getAddress(),
              computePoolAddress(await factory.getAddress(), [await tokens[1].getAddress(), await tokens[2].getAddress()], FeeAmount.MEDIUM),
              3
            )
            .to.emit(tokens[2], 'Transfer')
            .withArgs(
              computePoolAddress(await factory.getAddress(), [await tokens[1].getAddress(), await tokens[2].getAddress()], FeeAmount.MEDIUM),
              await trader.getAddress(),
              1
            )
        })
      })

      describe('ETH input', () => {
        describe('WETH9', () => {
          beforeEach(async () => {
            await createPoolWETH9(await tokens[0].getAddress())
          })

          it('WETH9 -> 0', async () => {
            const pool = await factory.getPool(await weth9.getAddress(), await tokens[0].getAddress(), FeeAmount.MEDIUM)

            // get balances before
            const poolBefore = await getBalances(pool)
            const traderBefore = await getBalances(await trader.getAddress())

            await expect(exactInput([await weth9.getAddress(), await tokens[0].getAddress()]))
              .to.emit(weth9, 'Deposit')
              .withArgs(await router.getAddress(), 3)

            // get balances after
            const poolAfter = await getBalances(pool)
            const traderAfter = await getBalances(await trader.getAddress())

            expect(traderAfter.token0).to.be.eq(traderBefore.token0 + 1n)
            expect(poolAfter.weth9).to.be.eq(poolBefore.weth9 + 3n)
            expect(poolAfter.token0).to.be.eq(poolBefore.token0 - 1n)
          })

          it('WETH9 -> 0 -> 1', async () => {
            const traderBefore = await getBalances(await trader.getAddress())

            await expect(exactInput([await weth9.getAddress(), await tokens[0].getAddress(), await tokens[1].getAddress()], 5))
              .to.emit(weth9, 'Deposit')
              .withArgs(await router.getAddress(), 5)

            const traderAfter = await getBalances(await trader.getAddress())

            expect(traderAfter.token1).to.be.eq(traderBefore.token1 + 1n)
          })
        })
      })

      describe('ETH output', () => {
        describe('WETH9', () => {
          beforeEach(async () => {
            await createPoolWETH9(await tokens[0].getAddress())
            await createPoolWETH9(await tokens[1].getAddress())
          })

          it('0 -> WETH9', async () => {
            const pool = await factory.getPool(await tokens[0].getAddress(), await weth9.getAddress(), FeeAmount.MEDIUM)

            // get balances before
            const poolBefore = await getBalances(pool)
            const traderBefore = await getBalances(await trader.getAddress())

            await expect(exactInput([await tokens[0].getAddress(), await weth9.getAddress()]))
              .to.emit(weth9, 'Withdrawal')
              .withArgs(await router.getAddress(), 1)

            // get balances after
            const poolAfter = await getBalances(pool)
            const traderAfter = await getBalances(await trader.getAddress())

            expect(traderAfter.token0).to.be.eq(traderBefore.token0 - 3n)
            expect(poolAfter.weth9).to.be.eq(poolBefore.weth9 - 1n)
            expect(poolAfter.token0).to.be.eq(poolBefore.token0 + 3n)
          })

          it('0 -> 1 -> WETH9', async () => {
            // get balances before
            const traderBefore = await getBalances(await trader.getAddress())

            await expect(exactInput([await tokens[0].getAddress(), await tokens[1].getAddress(), await weth9.getAddress()], 5))
              .to.emit(weth9, 'Withdrawal')
              .withArgs(await router.getAddress(), 1)

            // get balances after
            const traderAfter = await getBalances(await trader.getAddress())

            expect(traderAfter.token0).to.be.eq(traderBefore.token0 - 5n)
          })
        })
      })
    })

    describe('#exactInputSingle', () => {
      async function exactInputSingle(
        tokenIn: string,
        tokenOut: string,
        amountIn: number = 3,
        amountOutMinimum: number = 1,
        sqrtPriceLimitX96?: bigint
      ): Promise<ContractTransactionResponse> {
        const inputIsWETH = await weth9.getAddress() === tokenIn
        const outputIsWETH9 = tokenOut === await weth9.getAddress()

        const value = inputIsWETH ? amountIn : 0

        const params = {
          tokenIn,
          tokenOut,
          fee: FeeAmount.MEDIUM,
          recipient: outputIsWETH9 ? ADDRESS_THIS : MSG_SENDER,
          amountIn,
          amountOutMinimum,
          sqrtPriceLimitX96: sqrtPriceLimitX96 ?? 0,
        }

        const data = [router.interface.encodeFunctionData('exactInputSingle', [params])]
        if (outputIsWETH9) {
          data.push(await encodeUnwrapWETH9(amountOutMinimum))
        }

        // ensure that the swap fails if the limit is any tighter
        const amountOut = await router.connect(trader).exactInputSingle.staticCall(params, { value })
        expect(Number(amountOut)).to.be.eq(amountOutMinimum)

        // optimized for the gas test
        return data.length === 1
          ? router.connect(trader).exactInputSingle(params, { value })
          : router.connect(trader)['multicall(bytes[])'](data, { value })
      }

      it('0 -> 1', async () => {
        const pool = await factory.getPool(await tokens[0].getAddress(), await tokens[1].getAddress(), FeeAmount.MEDIUM)

        // get balances before
        const poolBefore = await getBalances(pool)
        const traderBefore = await getBalances(await trader.getAddress())

        await exactInputSingle(await tokens[0].getAddress(), await tokens[1].getAddress())

        // get balances after
        const poolAfter = await getBalances(pool)
        const traderAfter = await getBalances(await trader.getAddress())

        expect(traderAfter.token0).to.be.eq(traderBefore.token0 - 3n)
          expect(traderAfter.token1).to.be.eq(traderBefore.token1 + 1n)
          expect(poolAfter.token0).to.be.eq(poolBefore.token0 + 3n)
          expect(poolAfter.token1).to.be.eq(poolBefore.token1 - 1n)
      })

      it('1 -> 0', async () => {
        const pool = await factory.getPool(await tokens[1].getAddress(), await tokens[0].getAddress(), FeeAmount.MEDIUM)

        // get balances before
        const poolBefore = await getBalances(pool)
        const traderBefore = await getBalances(await trader.getAddress())

        await exactInputSingle(await tokens[1].getAddress(), await tokens[0].getAddress())

        // get balances after
        const poolAfter = await getBalances(pool)
        const traderAfter = await getBalances(await trader.getAddress())

        expect(traderAfter.token0).to.be.eq(traderBefore.token0 + 1n)
          expect(traderAfter.token1).to.be.eq(traderBefore.token1 - 3n)
          expect(poolAfter.token0).to.be.eq(poolBefore.token0 - 1n)
          expect(poolAfter.token1).to.be.eq(poolBefore.token1 + 3n)
      })

      describe('ETH input', () => {
        describe('WETH9', () => {
          beforeEach(async () => {
            await createPoolWETH9(await tokens[0].getAddress())
          })

          it('WETH9 -> 0', async () => {
            const pool = await factory.getPool(await weth9.getAddress(), await tokens[0].getAddress(), FeeAmount.MEDIUM)

            // get balances before
            const poolBefore = await getBalances(pool)
            const traderBefore = await getBalances(await trader.getAddress())

            await expect(exactInputSingle(await weth9.getAddress(), await tokens[0].getAddress()))
              .to.emit(weth9, 'Deposit')
              .withArgs(await router.getAddress(), 3)

            // get balances after
            const poolAfter = await getBalances(pool)
            const traderAfter = await getBalances(await trader.getAddress())

            expect(traderAfter.token0).to.be.eq(traderBefore.token0 + 1n)
            expect(poolAfter.weth9).to.be.eq(poolBefore.weth9 + 3n)
            expect(poolAfter.token0).to.be.eq(poolBefore.token0 - 1n)
          })
        })
      })

      describe('ETH output', () => {
        describe('WETH9', () => {
          beforeEach(async () => {
            await createPoolWETH9(await tokens[0].getAddress())
            await createPoolWETH9(await tokens[1].getAddress())
          })

          it('0 -> WETH9', async () => {
            const pool = await factory.getPool(await tokens[0].getAddress(), await weth9.getAddress(), FeeAmount.MEDIUM)

            // get balances before
            const poolBefore = await getBalances(pool)
            const traderBefore = await getBalances(await trader.getAddress())

            await expect(exactInputSingle(await tokens[0].getAddress(), await weth9.getAddress()))
              .to.emit(weth9, 'Withdrawal')
              .withArgs(await router.getAddress(), 1)

            // get balances after
            const poolAfter = await getBalances(pool)
            const traderAfter = await getBalances(await trader.getAddress())

            expect(traderAfter.token0).to.be.eq(traderBefore.token0 - 3n)
            expect(poolAfter.weth9).to.be.eq(poolBefore.weth9 - 1n)
            expect(poolAfter.token0).to.be.eq(poolBefore.token0 + 3n)
          })
        })
      })
    })

    describe('#exactOutput', () => {
      async function exactOutput(
        tokens: string[],
        amountOut: number = 1,
        amountInMaximum: number = 3
      ): Promise<ContractTransactionResponse> {
        const inputIsWETH9 = tokens[0] === await weth9.getAddress()
        const outputIsWETH9 = tokens[tokens.length - 1] === await weth9.getAddress()

        const value = inputIsWETH9 ? amountInMaximum : 0

        const params = {
          path: encodePath(tokens.slice().reverse(), new Array(tokens.length - 1).fill(FeeAmount.MEDIUM)),
          recipient: outputIsWETH9 ? ADDRESS_THIS : MSG_SENDER,
          amountOut,
          amountInMaximum,
        }

        const data = [router.interface.encodeFunctionData('exactOutput', [params])]
        if (inputIsWETH9) {
          data.push(router.interface.encodeFunctionData('refundETH'))
        }

        if (outputIsWETH9) {
          data.push(await encodeUnwrapWETH9(amountOut))
        }

        // ensure that the swap fails if the limit is any tighter
        const amountIn = await router.connect(trader).exactOutput.staticCall(params, { value })
        expect(Number(amountIn)).to.be.eq(amountInMaximum)

        return router.connect(trader)['multicall(bytes[])'](data, { value })
      }

      describe('single-pool', () => {
        it('0 -> 1', async () => {
          const pool = await factory.getPool(await tokens[0].getAddress(), await tokens[1].getAddress(), FeeAmount.MEDIUM)

          // get balances before
          const poolBefore = await getBalances(pool)
          const traderBefore = await getBalances(await trader.getAddress())

          await exactOutput(await Promise.all(tokens.slice(0, 2).map((token) => token.getAddress())))

          // get balances after
          const poolAfter = await getBalances(pool)
          const traderAfter = await getBalances(await trader.getAddress())

          expect(traderAfter.token0).to.be.eq(traderBefore.token0 - 3n)
          expect(traderAfter.token1).to.be.eq(traderBefore.token1 + 1n)
          expect(poolAfter.token0).to.be.eq(poolBefore.token0 + 3n)
          expect(poolAfter.token1).to.be.eq(poolBefore.token1 - 1n)
        })

        it('1 -> 0', async () => {
          const pool = await factory.getPool(await tokens[1].getAddress(), await tokens[0].getAddress(), FeeAmount.MEDIUM)

          // get balances before
          const poolBefore = await getBalances(pool)
          const traderBefore = await getBalances(await trader.getAddress())

          await exactOutput(
            await Promise.all(
              tokens
                .slice(0, 2)
                .reverse()
                .map((token) => token.getAddress())
            )
          )

          // get balances after
          const poolAfter = await getBalances(pool)
          const traderAfter = await getBalances(await trader.getAddress())

          expect(traderAfter.token0).to.be.eq(traderBefore.token0 + 1n)
          expect(traderAfter.token1).to.be.eq(traderBefore.token1 - 3n)
          expect(poolAfter.token0).to.be.eq(poolBefore.token0 - 1n)
          expect(poolAfter.token1).to.be.eq(poolBefore.token1 + 3n)
        })
      })

      describe('multi-pool', () => {
        it('0 -> 1 -> 2', async () => {
          const traderBefore = await getBalances(await trader.getAddress())

          await exactOutput(
            await Promise.all(tokens.map((token) => token.getAddress())),
            1,
            5
          )

          const traderAfter = await getBalances(await trader.getAddress())

          expect(traderAfter.token0).to.be.eq(traderBefore.token0 - 5n)
          expect(traderAfter.token2).to.be.eq(traderBefore.token2 + 1n)
        })

        it('2 -> 1 -> 0', async () => {
          const traderBefore = await getBalances(await trader.getAddress())

          await exactOutput((await Promise.all(tokens.map((token) => token.getAddress()))).reverse(), 1, 5)

          const traderAfter = await getBalances(await trader.getAddress())

          expect(traderAfter.token2).to.be.eq(traderBefore.token2 - 5n)
          expect(traderAfter.token0).to.be.eq(traderBefore.token0 + 1n)
        })

        it('events', async () => {
          await expect(
            exactOutput(
              await Promise.all(tokens.map((token) => token.getAddress())),
              1,
              5
            )
          )
            .to.emit(tokens[2], 'Transfer')
            .withArgs(
              computePoolAddress(await factory.getAddress(), [await tokens[2].getAddress(), await tokens[1].getAddress()], FeeAmount.MEDIUM),
              await trader.getAddress(),
              1
            )
            .to.emit(tokens[1], 'Transfer')
            .withArgs(
              computePoolAddress(await factory.getAddress(), [await tokens[1].getAddress(), await tokens[0].getAddress()], FeeAmount.MEDIUM),
              computePoolAddress(await factory.getAddress(), [await tokens[2].getAddress(), await tokens[1].getAddress()], FeeAmount.MEDIUM),
              3
            )
            .to.emit(tokens[0], 'Transfer')
            .withArgs(
              await trader.getAddress(),
              computePoolAddress(await factory.getAddress(), [await tokens[1].getAddress(), await tokens[0].getAddress()], FeeAmount.MEDIUM),
              5
            )
        })
      })

      describe('ETH input', () => {
        describe('WETH9', () => {
          beforeEach(async () => {
            await createPoolWETH9(await tokens[0].getAddress())
          })

          it('WETH9 -> 0', async () => {
            const pool = await factory.getPool(await weth9.getAddress(), await tokens[0].getAddress(), FeeAmount.MEDIUM)

            // get balances before
            const poolBefore = await getBalances(pool)
            const traderBefore = await getBalances(await trader.getAddress())

            await expect(exactOutput([await weth9.getAddress(), await tokens[0].getAddress()]))
              .to.emit(weth9, 'Deposit')
              .withArgs(await router.getAddress(), 3)

            // get balances after
            const poolAfter = await getBalances(pool)
            const traderAfter = await getBalances(await trader.getAddress())

            expect(traderAfter.token0).to.be.eq(traderBefore.token0 + 1n)
            expect(poolAfter.weth9).to.be.eq(poolBefore.weth9 + 3n)
            expect(poolAfter.token0).to.be.eq(poolBefore.token0 - 1n)
          })

          it('WETH9 -> 0 -> 1', async () => {
            const traderBefore = await getBalances(await trader.getAddress())

            await expect(exactOutput([await weth9.getAddress(), await tokens[0].getAddress(), await tokens[1].getAddress()], 1, 5))
              .to.emit(weth9, 'Deposit')
              .withArgs(await router.getAddress(), 5)

            const traderAfter = await getBalances(await trader.getAddress())

            expect(traderAfter.token1).to.be.eq(traderBefore.token1 + 1n)
          })
        })
      })

      describe('ETH output', () => {
        describe('WETH9', () => {
          beforeEach(async () => {
            await createPoolWETH9(await tokens[0].getAddress())
            await createPoolWETH9(await tokens[1].getAddress())
          })

          it('0 -> WETH9', async () => {
            const pool = await factory.getPool(await tokens[0].getAddress(), await weth9.getAddress(), FeeAmount.MEDIUM)

            // get balances before
            const poolBefore = await getBalances(pool)
            const traderBefore = await getBalances(await trader.getAddress())

            await expect(exactOutput([await tokens[0].getAddress(), await weth9.getAddress()]))
              .to.emit(weth9, 'Withdrawal')
              .withArgs(await router.getAddress(), 1)

            // get balances after
            const poolAfter = await getBalances(pool)
            const traderAfter = await getBalances(await trader.getAddress())

            expect(traderAfter.token0).to.be.eq(traderBefore.token0 - 3n)
            expect(poolAfter.weth9).to.be.eq(poolBefore.weth9 - 1n)
            expect(poolAfter.token0).to.be.eq(poolBefore.token0 + 3n)
          })

          it('0 -> 1 -> WETH9', async () => {
            // get balances before
            const traderBefore = await getBalances(await trader.getAddress())

            await expect(exactOutput([await tokens[0].getAddress(), await tokens[1].getAddress(), await weth9.getAddress()], 1, 5))
              .to.emit(weth9, 'Withdrawal')
              .withArgs(await router.getAddress(), 1)

            // get balances after
            const traderAfter = await getBalances(await trader.getAddress())

            expect(traderAfter.token0).to.be.eq(traderBefore.token0 - 5n)
          })
        })
      })
    })

    describe('#exactOutputSingle', () => {
      async function exactOutputSingle(
        tokenIn: string,
        tokenOut: string,
        amountOut: number = 1,
        amountInMaximum: number = 3,
        sqrtPriceLimitX96?: bigint
      ): Promise<ContractTransactionResponse> {
        const inputIsWETH9 = tokenIn === await weth9.getAddress()
        const outputIsWETH9 = tokenOut === await weth9.getAddress()

        const value = inputIsWETH9 ? amountInMaximum : 0

        const params = {
          tokenIn,
          tokenOut,
          fee: FeeAmount.MEDIUM,
          recipient: outputIsWETH9 ? ADDRESS_THIS : MSG_SENDER,
          amountOut,
          amountInMaximum,
          sqrtPriceLimitX96: sqrtPriceLimitX96 ?? 0,
        }

        const data = [router.interface.encodeFunctionData('exactOutputSingle', [params])]
        if (inputIsWETH9) {
          data.push(router.interface.encodeFunctionData('refundETH'))
        }
        if (outputIsWETH9) {
          data.push(await encodeUnwrapWETH9(amountOut))
        }

        // ensure that the swap fails if the limit is any tighter
        const amountIn = await router.connect(trader).exactOutputSingle.staticCall(params, { value })
        expect(Number(amountIn)).to.be.eq(amountInMaximum)

        return router.connect(trader)['multicall(bytes[])'](data, { value })
      }

      it('0 -> 1', async () => {
        const pool = await factory.getPool(await tokens[0].getAddress(), await tokens[1].getAddress(), FeeAmount.MEDIUM)

        // get balances before
        const poolBefore = await getBalances(pool)
        const traderBefore = await getBalances(await trader.getAddress())

        await exactOutputSingle(await tokens[0].getAddress(), await tokens[1].getAddress())

        // get balances after
        const poolAfter = await getBalances(pool)
        const traderAfter = await getBalances(await trader.getAddress())

        expect(traderAfter.token0).to.be.eq(traderBefore.token0 - 3n)
        expect(traderAfter.token1).to.be.eq(traderBefore.token1 + 1n)
        expect(poolAfter.token0).to.be.eq(poolBefore.token0 + 3n)
        expect(poolAfter.token1).to.be.eq(poolBefore.token1 - 1n)
      })

      it('1 -> 0', async () => {
        const pool = await factory.getPool(await tokens[1].getAddress(), await tokens[0].getAddress(), FeeAmount.MEDIUM)

        // get balances before
        const poolBefore = await getBalances(pool)
        const traderBefore = await getBalances(await trader.getAddress())

        await exactOutputSingle(await tokens[1].getAddress(), await tokens[0].getAddress())

        // get balances after
        const poolAfter = await getBalances(pool)
        const traderAfter = await getBalances(await trader.getAddress())

        expect(traderAfter.token0).to.be.eq(traderBefore.token0 + 1n)
        expect(traderAfter.token1).to.be.eq(traderBefore.token1 - 3n)
        expect(poolAfter.token0).to.be.eq(poolBefore.token0 - 1n)
        expect(poolAfter.token1).to.be.eq(poolBefore.token1 + 3n)
      })

      describe('ETH input', () => {
        describe('WETH9', () => {
          beforeEach(async () => {
            await createPoolWETH9(await tokens[0].getAddress())
          })

          it('WETH9 -> 0', async () => {
            const pool = await factory.getPool(await weth9.getAddress(), await tokens[0].getAddress(), FeeAmount.MEDIUM)

            // get balances before
            const poolBefore = await getBalances(pool)
            const traderBefore = await getBalances(await trader.getAddress())

            await expect(exactOutputSingle(await weth9.getAddress(), await tokens[0].getAddress()))
              .to.emit(weth9, 'Deposit')
              .withArgs(await router.getAddress(), 3)

            // get balances after
            const poolAfter = await getBalances(pool)
            const traderAfter = await getBalances(await trader.getAddress())

            expect(traderAfter.token0).to.be.eq(traderBefore.token0 + 1n)
            expect(poolAfter.weth9).to.be.eq(poolBefore.weth9 + 3n)
            expect(poolAfter.token0).to.be.eq(poolBefore.token0 - 1n)
          })
        })
      })

      describe('ETH output', () => {
        describe('WETH9', () => {
          beforeEach(async () => {
            await createPoolWETH9(await tokens[0].getAddress())
            await createPoolWETH9(await tokens[1].getAddress())
          })

          it('0 -> WETH9', async () => {
            const pool = await factory.getPool(await tokens[0].getAddress(), await weth9.getAddress(), FeeAmount.MEDIUM)

            // get balances before
            const poolBefore = await getBalances(pool)
            const traderBefore = await getBalances(await trader.getAddress())

            await expect(exactOutputSingle(await tokens[0].getAddress(), await weth9.getAddress()))
              .to.emit(weth9, 'Withdrawal')
              .withArgs(await router.getAddress(), 1)

            // get balances after
            const poolAfter = await getBalances(pool)
            const traderAfter = await getBalances(await trader.getAddress())

            expect(traderAfter.token0).to.be.eq(traderBefore.token0 - 3n)
            expect(poolAfter.weth9).to.be.eq(poolBefore.weth9 - 1n)
            expect(poolAfter.token0).to.be.eq(poolBefore.token0 + 3n)
          })
        })
      })
    })

    describe('*WithFee', () => {
      const feeRecipient = '0xfEE0000000000000000000000000000000000000'

      it('#sweepTokenWithFee', async () => {
        const amountOutMinimum = 100
        const params = {
          path: encodePath([await tokens[0].getAddress(), await tokens[1].getAddress()], [FeeAmount.MEDIUM]),
          recipient: ADDRESS_THIS,
          amountIn: 102,
          amountOutMinimum: 0,
        }

        const functionSignature = 'sweepTokenWithFee(address,uint256,address,uint256,address)'

        const data = [
          router.interface.encodeFunctionData('exactInput', [params]),
          encodeRouterCommand(router, functionSignature, [
            await tokens[1].getAddress(),
            amountOutMinimum,
            await trader.getAddress(),
            100,
            feeRecipient,
          ]),
        ]
        await router.connect(trader)['multicall(bytes[])'](data)
        const balance = await tokens[1].balanceOf(feeRecipient)
        expect(balance === 1n).to.be.eq(true)
      })

      it('#unwrapWETH9WithFee', async () => {
        const startBalance = await ethers.provider.getBalance(feeRecipient)
        await createPoolWETH9(await tokens[0].getAddress())
        const amountOutMinimum = 100
        const params = {
          path: encodePath([await tokens[0].getAddress(), await weth9.getAddress()], [FeeAmount.MEDIUM]),
          recipient: ADDRESS_THIS,
          amountIn: 102,
          amountOutMinimum: 0,
        }

        const functionSignature = 'unwrapWETH9WithFee(uint256,address,uint256,address)'

        const data = [
          router.interface.encodeFunctionData('exactInput', [params]),
          encodeRouterCommand(router, functionSignature, [
            amountOutMinimum,
            await trader.getAddress(),
            100,
            feeRecipient,
          ]),
        ]
        await router.connect(trader)['multicall(bytes[])'](data)
        const endBalance = await ethers.provider.getBalance(feeRecipient)
        expect(endBalance - startBalance === 1n).to.be.eq(true)
      })
    })
  })

  async function createV2Pool(tokenA: TestERC20, tokenB: TestERC20): Promise<IUniswapV2Pair> {
    await factoryV2.createPair(await tokenA.getAddress(), await tokenB.getAddress())

    const pairAddress = await factoryV2.getPair(await tokenA.getAddress(), await tokenB.getAddress())
    const pair = asDeployedContract<IUniswapV2Pair>(new ethers.Contract(pairAddress, PAIR_V2_ABI, wallet))

    await tokenA.transfer(await pair.getAddress(), liquidity)
    await tokenB.transfer(await pair.getAddress(), liquidity)

    await pair.mint(await wallet.getAddress())

    return pair
  }

  describe('swaps - v2', () => {
    let pairs: IUniswapV2Pair[]
    let wethPairs: IUniswapV2Pair[]

    async function createPoolWETH9(token: TestERC20) {
      await weth9.deposit({ value: liquidity })
      return createV2Pool((weth9 as unknown) as TestERC20, token)
    }

    beforeEach('create 0-1 and 1-2 pools', async () => {
      const pair01 = await createV2Pool(tokens[0], tokens[1])
      const pair12 = await createV2Pool(tokens[1], tokens[2])
      pairs = [pair01, pair12]
    })

    describe('#swapExactTokensForTokens', () => {
      async function exactInput(
        tokens: string[],
        amountIn: number = 2,
        amountOutMinimum: number = 1
      ): Promise<ContractTransactionResponse> {
        const inputIsWETH = await weth9.getAddress() === tokens[0]
        const outputIsWETH9 = tokens[tokens.length - 1] === await weth9.getAddress()

        const value = inputIsWETH ? amountIn : 0

        const params: [number, number, string[], string] = [
          amountIn,
          amountOutMinimum,
          tokens,
          outputIsWETH9 ? ADDRESS_THIS : MSG_SENDER,
        ]

        const data = [router.interface.encodeFunctionData('swapExactTokensForTokens', params)]
        if (outputIsWETH9) {
          data.push(await encodeUnwrapWETH9(amountOutMinimum))
        }

        // ensure that the swap fails if the limit is any tighter
        const paramsWithValue: [number, number, string[], string, { value: number }] = [...params, { value }]
        const amountOut = await router.connect(trader).swapExactTokensForTokens.staticCall(...paramsWithValue)
        expect(Number(amountOut)).to.be.eq(amountOutMinimum)

        return router.connect(trader)['multicall(bytes[])'](data, { value })
      }

      describe('single-pool', () => {
        it('0 -> 1', async () => {
          // get balances before
          const poolBefore = await getBalances(await pairs[0].getAddress())
          const traderBefore = await getBalances(await trader.getAddress())

          await exactInput(await Promise.all(tokens.slice(0, 2).map((token) => token.getAddress())))

          // get balances after
          const poolAfter = await getBalances(await pairs[0].getAddress())
          const traderAfter = await getBalances(await trader.getAddress())

          expect(traderAfter.token0).to.be.eq(traderBefore.token0 - 2n)
          expect(traderAfter.token1).to.be.eq(traderBefore.token1 + 1n)
          expect(poolAfter.token0).to.be.eq(poolBefore.token0 + 2n)
          expect(poolAfter.token1).to.be.eq(poolBefore.token1 - 1n)
        })

        it('1 -> 0', async () => {
          // get balances before
          const poolBefore = await getBalances(await pairs[0].getAddress())
          const traderBefore = await getBalances(await trader.getAddress())

          await exactInput(
            await Promise.all(
              tokens
                .slice(0, 2)
                .reverse()
                .map((token) => token.getAddress())
            )
          )

          // get balances after
          const poolAfter = await getBalances(await pairs[0].getAddress())
          const traderAfter = await getBalances(await trader.getAddress())

          expect(traderAfter.token0).to.be.eq(traderBefore.token0 + 1n)
          expect(traderAfter.token1).to.be.eq(traderBefore.token1 - 2n)
          expect(poolAfter.token0).to.be.eq(poolBefore.token0 - 1n)
          expect(poolAfter.token1).to.be.eq(poolBefore.token1 + 2n)
        })
      })

      describe('multi-pool', () => {
        it('0 -> 1 -> 2', async () => {
          const traderBefore = await getBalances(await trader.getAddress())
          await exactInput(
            await Promise.all(tokens.map((token) => token.getAddress())),
            5,
            3
          )
          const traderAfter = await getBalances(await trader.getAddress())
          expect(traderAfter.token0).to.be.eq(traderBefore.token0 - 5n)
          expect(traderAfter.token2).to.be.eq(traderBefore.token2 + 3n)
        })
        it('2 -> 1 -> 0', async () => {
          const traderBefore = await getBalances(await trader.getAddress())
          await exactInput((await Promise.all(tokens.map((token) => token.getAddress()))).reverse(), 5, 3)
          const traderAfter = await getBalances(await trader.getAddress())
          expect(traderAfter.token2).to.be.eq(traderBefore.token2 - 5n)
          expect(traderAfter.token0).to.be.eq(traderBefore.token0 + 3n)
        })

        it('events', async () => {
          await expect(
            exactInput(
              await Promise.all(tokens.map((token) => token.getAddress())),
              5,
              3
            )
          )
            .to.emit(tokens[0], 'Transfer')
            .withArgs(await trader.getAddress(), await pairs[0].getAddress(), 5)
            .to.emit(tokens[1], 'Transfer')
            .withArgs(await pairs[0].getAddress(), await pairs[1].getAddress(), 4)
            .to.emit(tokens[2], 'Transfer')
            .withArgs(await pairs[1].getAddress(), await trader.getAddress(), 3)
        })
      })

      describe('ETH input', () => {
        describe('WETH9', () => {
          beforeEach(async () => {
            const pair = await createPoolWETH9(tokens[0])
            wethPairs = [pair]
          })

          it('WETH9 -> 0', async () => {
            // get balances before
            const poolBefore = await getBalances(await wethPairs[0].getAddress())
            const traderBefore = await getBalances(await trader.getAddress())
            await expect(exactInput([await weth9.getAddress(), await tokens[0].getAddress()]))
              .to.emit(weth9, 'Deposit')
              .withArgs(await router.getAddress(), 2)
            // get balances after
            const poolAfter = await getBalances(await wethPairs[0].getAddress())
            const traderAfter = await getBalances(await trader.getAddress())
            expect(traderAfter.token0).to.be.eq(traderBefore.token0 + 1n)
            expect(poolAfter.weth9).to.be.eq(poolBefore.weth9 + 2n)
            expect(poolAfter.token0).to.be.eq(poolBefore.token0 - 1n)
          })

          it('WETH9 -> 0 -> 1', async () => {
            const traderBefore = await getBalances(await trader.getAddress())
            await expect(exactInput([await weth9.getAddress(), await tokens[0].getAddress(), await tokens[1].getAddress()], 5, 3))
              .to.emit(weth9, 'Deposit')
              .withArgs(await router.getAddress(), 5)
            const traderAfter = await getBalances(await trader.getAddress())
            expect(traderAfter.token1).to.be.eq(traderBefore.token1 + 3n)
          })
        })
      })

      describe('ETH output', () => {
        describe('WETH9', () => {
          beforeEach(async () => {
            const pair0 = await createPoolWETH9(tokens[0])
            const pair1 = await createPoolWETH9(tokens[1])
            wethPairs = [pair0, pair1]
          })

          it('0 -> WETH9', async () => {
            // get balances before
            const poolBefore = await getBalances(await wethPairs[0].getAddress())
            const traderBefore = await getBalances(await trader.getAddress())

            await expect(exactInput([await tokens[0].getAddress(), await weth9.getAddress()]))
              .to.emit(weth9, 'Withdrawal')
              .withArgs(await router.getAddress(), 1)

            // get balances after
            const poolAfter = await getBalances(await wethPairs[0].getAddress())
            const traderAfter = await getBalances(await trader.getAddress())

            expect(traderAfter.token0).to.be.eq(traderBefore.token0 - 2n)
            expect(poolAfter.weth9).to.be.eq(poolBefore.weth9 - 1n)
            expect(poolAfter.token0).to.be.eq(poolBefore.token0 + 2n)
          })

          it('0 -> 1 -> WETH9', async () => {
            // get balances before
            const traderBefore = await getBalances(await trader.getAddress())

            await expect(
              exactInput([await tokens[0].getAddress(), await tokens[1].getAddress(), await weth9.getAddress()], 5, 3)
            )
              .to.emit(weth9, 'Withdrawal')
              .withArgs(await router.getAddress(), 3)

            // get balances after
            const traderAfter = await getBalances(await trader.getAddress())

            expect(traderAfter.token0).to.be.eq(traderBefore.token0 - 5n)
          })
        })
      })
    })

    describe('#swapTokensForExactTokens', () => {
      async function exactOutput(
        tokens: string[],
        amountOut: number = 1,
        amountInMaximum: number = 2
      ): Promise<ContractTransactionResponse> {
        const inputIsWETH9 = tokens[0] === await weth9.getAddress()
        const outputIsWETH9 = tokens[tokens.length - 1] === await weth9.getAddress()

        const value = inputIsWETH9 ? amountInMaximum : 0

        const params: [number, number, string[], string] = [
          amountOut,
          amountInMaximum,
          tokens,
          outputIsWETH9 ? ADDRESS_THIS : MSG_SENDER,
        ]

        const data = [router.interface.encodeFunctionData('swapTokensForExactTokens', params)]
        if (inputIsWETH9) {
          data.push(router.interface.encodeFunctionData('refundETH'))
        }
        if (outputIsWETH9) {
          data.push(await encodeUnwrapWETH9(amountOut))
        }

        // ensure that the swap fails if the limit is any tighter
        const paramsWithValue: [number, number, string[], string, { value: number }] = [...params, { value }]
        const amountIn = await router.connect(trader).swapTokensForExactTokens.staticCall(...paramsWithValue)
        expect(Number(amountIn)).to.be.eq(amountInMaximum)

        return router.connect(trader)['multicall(bytes[])'](data, { value })
      }

      describe('single-pool', () => {
        it('0 -> 1', async () => {
          // get balances before
          const poolBefore = await getBalances(await pairs[0].getAddress())
          const traderBefore = await getBalances(await trader.getAddress())

          await exactOutput(await Promise.all(tokens.slice(0, 2).map((token) => token.getAddress())))

          // get balances after
          const poolAfter = await getBalances(await pairs[0].getAddress())
          const traderAfter = await getBalances(await trader.getAddress())
          expect(traderAfter.token0).to.be.eq(traderBefore.token0 - 2n)
          expect(traderAfter.token1).to.be.eq(traderBefore.token1 + 1n)
          expect(poolAfter.token0).to.be.eq(poolBefore.token0 + 2n)
          expect(poolAfter.token1).to.be.eq(poolBefore.token1 - 1n)
        })

        it('1 -> 0', async () => {
          // get balances before
          const poolBefore = await getBalances(await pairs[0].getAddress())
          const traderBefore = await getBalances(await trader.getAddress())
          await exactOutput(
            await Promise.all(
              tokens
                .slice(0, 2)
                .reverse()
                .map((token) => token.getAddress())
            )
          )
          // get balances after
          const poolAfter = await getBalances(await pairs[0].getAddress())
          const traderAfter = await getBalances(await trader.getAddress())
          expect(traderAfter.token0).to.be.eq(traderBefore.token0 + 1n)
          expect(traderAfter.token1).to.be.eq(traderBefore.token1 - 2n)
          expect(poolAfter.token0).to.be.eq(poolBefore.token0 - 1n)
          expect(poolAfter.token1).to.be.eq(poolBefore.token1 + 2n)
        })
      })

      describe('multi-pool', () => {
        it('0 -> 1 -> 2', async () => {
          const traderBefore = await getBalances(await trader.getAddress())
          await exactOutput(
            await Promise.all(tokens.map((token) => token.getAddress())),
            1,
            3
          )
          const traderAfter = await getBalances(await trader.getAddress())
          expect(traderAfter.token0).to.be.eq(traderBefore.token0 - 3n)
          expect(traderAfter.token2).to.be.eq(traderBefore.token2 + 1n)
        })

        it('2 -> 1 -> 0', async () => {
          const traderBefore = await getBalances(await trader.getAddress())
          await exactOutput((await Promise.all(tokens.map((token) => token.getAddress()))).reverse(), 1, 3)
          const traderAfter = await getBalances(await trader.getAddress())
          expect(traderAfter.token2).to.be.eq(traderBefore.token2 - 3n)
          expect(traderAfter.token0).to.be.eq(traderBefore.token0 + 1n)
        })

        it('events', async () => {
          await expect(
            exactOutput(
              await Promise.all(tokens.map((token) => token.getAddress())),
              1,
              3
            )
          )
            .to.emit(tokens[2], 'Transfer')
            .withArgs(await pairs[1].getAddress(), await trader.getAddress(), 1)
            .to.emit(tokens[1], 'Transfer')
            .withArgs(await pairs[0].getAddress(), await pairs[1].getAddress(), 2)
            .to.emit(tokens[0], 'Transfer')
            .withArgs(await trader.getAddress(), await pairs[0].getAddress(), 3)
        })
      })

      describe('ETH input', () => {
        describe('WETH9', () => {
          beforeEach(async () => {
            const pair = await createPoolWETH9(tokens[0])
            wethPairs = [pair]
          })

          it('WETH9 -> 0', async () => {
            // get balances before
            const poolBefore = await getBalances(await wethPairs[0].getAddress())
            const traderBefore = await getBalances(await trader.getAddress())
            await expect(exactOutput([await weth9.getAddress(), await tokens[0].getAddress()]))
              .to.emit(weth9, 'Deposit')
              .withArgs(await router.getAddress(), 2)
            // get balances after
            const poolAfter = await getBalances(await wethPairs[0].getAddress())
            const traderAfter = await getBalances(await trader.getAddress())
            expect(traderAfter.token0).to.be.eq(traderBefore.token0 + 1n)
            expect(poolAfter.weth9).to.be.eq(poolBefore.weth9 + 2n)
            expect(poolAfter.token0).to.be.eq(poolBefore.token0 - 1n)
          })

          it('WETH9 -> 0 -> 1', async () => {
            const traderBefore = await getBalances(await trader.getAddress())
            await expect(exactOutput([await weth9.getAddress(), await tokens[0].getAddress(), await tokens[1].getAddress()], 1, 3))
              .to.emit(weth9, 'Deposit')
              .withArgs(await router.getAddress(), 3)
            const traderAfter = await getBalances(await trader.getAddress())
            expect(traderAfter.token1).to.be.eq(traderBefore.token1 + 1n)
          })
        })
      })

      describe('ETH output', () => {
        describe('WETH9', () => {
          beforeEach(async () => {
            const pair0 = await createPoolWETH9(tokens[0])
            const pair1 = await createPoolWETH9(tokens[1])
            wethPairs = [pair0, pair1]
          })

          it('0 -> WETH9', async () => {
            // get balances before
            const poolBefore = await getBalances(await wethPairs[0].getAddress())
            const traderBefore = await getBalances(await trader.getAddress())
            await expect(exactOutput([await tokens[0].getAddress(), await weth9.getAddress()]))
              .to.emit(weth9, 'Withdrawal')
              .withArgs(await router.getAddress(), 1)
            // get balances after
            const poolAfter = await getBalances(await wethPairs[0].getAddress())
            const traderAfter = await getBalances(await trader.getAddress())
            expect(traderAfter.token0).to.be.eq(traderBefore.token0 - 2n)
            expect(poolAfter.weth9).to.be.eq(poolBefore.weth9 - 1n)
            expect(poolAfter.token0).to.be.eq(poolBefore.token0 + 2n)
          })

          it('0 -> 1 -> WETH9', async () => {
            // get balances before
            const traderBefore = await getBalances(await trader.getAddress())
            await expect(exactOutput([await tokens[0].getAddress(), await tokens[1].getAddress(), await weth9.getAddress()], 1, 3))
              .to.emit(weth9, 'Withdrawal')
              .withArgs(await router.getAddress(), 1)
            // get balances after
            const traderAfter = await getBalances(await trader.getAddress())
            expect(traderAfter.token0).to.be.eq(traderBefore.token0 - 3n)
          })
        })
      })
    })
  })

  describe('swaps - v2 + v3', () => {
    beforeEach('create 0-1 and 1-2 pools', async () => {
      await createV3Pool(await tokens[0].getAddress(), await tokens[1].getAddress())
      await createV3Pool(await tokens[1].getAddress(), await tokens[2].getAddress())
    })

    beforeEach('create 0-1 and 1-2 pools', async () => {
      await createV2Pool(tokens[0], tokens[1])
      await createV2Pool(tokens[1], tokens[2])
    })

    async function exactInputV3(
      tokens: string[],
      amountIn: number = 3,
      amountOutMinimum: number = 1,
      recipient: string,
      skipAmountOutMinimumCheck: boolean = false
    ): Promise<string[]> {
      const params = {
        path: encodePath(tokens, new Array(tokens.length - 1).fill(FeeAmount.MEDIUM)),
        recipient,
        amountIn,
        amountOutMinimum,
      }

      const data = [router.interface.encodeFunctionData('exactInput', [params])]

      if (!skipAmountOutMinimumCheck) {
        // ensure that the swap fails if the limit is any tighter
        const amountOut = await router.connect(trader).exactInput.staticCall(params)
        expect(Number(amountOut)).to.be.eq(amountOutMinimum)
      }

      return data
    }

    async function exactOutputV3(
      tokens: string[],
      amountOut: number = 1,
      amountInMaximum: number = 3,
      recipient: string
    ): Promise<string[]> {
      const params = {
        path: encodePath(tokens.slice().reverse(), new Array(tokens.length - 1).fill(FeeAmount.MEDIUM)),
        recipient,
        amountOut,
        amountInMaximum,
      }

      const data = [router.interface.encodeFunctionData('exactOutput', [params])]

      // ensure that the swap fails if the limit is any tighter
      const amountIn = await router.connect(trader).exactOutput.staticCall(params)
      expect(Number(amountIn)).to.be.eq(amountInMaximum)

      return data
    }

    async function exactInputV2(
      tokens: string[],
      amountIn: number = 2,
      amountOutMinimum: number = 1,
      recipient: string,
      skipAmountOutMinimumCheck: boolean = false
    ): Promise<string[]> {
      const params: [number, number, string[], string] = [amountIn, amountOutMinimum, tokens, recipient]

      const data = [router.interface.encodeFunctionData('swapExactTokensForTokens', params)]

      if (!skipAmountOutMinimumCheck) {
        // ensure that the swap fails if the limit is any tighter
        const amountOut = await router.connect(trader).swapExactTokensForTokens.staticCall(...params)
        expect(Number(amountOut)).to.be.eq(amountOutMinimum)
      }

      return data
    }

    async function exactOutputV2(
      tokens: string[],
      amountOut: number = 1,
      amountInMaximum: number = 2,
      recipient: string
    ): Promise<string[]> {
      const params: [number, number, string[], string] = [amountOut, amountInMaximum, tokens, recipient]

      const data = [router.interface.encodeFunctionData('swapTokensForExactTokens', params)]

      // ensure that the swap fails if the limit is any tighter
      const amountIn = await router.connect(trader).swapTokensForExactTokens.staticCall(...params)
      expect(Number(amountIn)).to.be.eq(amountInMaximum)

      return data
    }

    describe('simple split route', async () => {
      it('sending directly', async () => {
        const swapV3 = await exactInputV3(
          await Promise.all(tokens.slice(0, 2).map((token) => token.getAddress())),
          3,
          1,
          MSG_SENDER
        )
        const swapV2 = await exactInputV2(
          await Promise.all(tokens.slice(0, 2).map((token) => token.getAddress())),
          2,
          1,
          MSG_SENDER
        )

        const traderBefore = await getBalances(await trader.getAddress())

        await router.connect(trader)['multicall(bytes[])']([...swapV3, ...swapV2])

        const traderAfter = await getBalances(await trader.getAddress())
        expect(traderAfter.token0).to.be.eq(traderBefore.token0 - 5n)
        expect(traderAfter.token1).to.be.eq(traderBefore.token1 + 2n)
      })

      it('sending to router and sweeping', async () => {
        const swapV3 = await exactInputV3(
          await Promise.all(tokens.slice(0, 2).map((token) => token.getAddress())),
          3,
          1,
          ADDRESS_THIS
        )
        const swapV2 = await exactInputV2(
          await Promise.all(tokens.slice(0, 2).map((token) => token.getAddress())),
          2,
          1,
          ADDRESS_THIS
        )

        const sweep = encodeSweep(await tokens[1].getAddress(), 2, await trader.getAddress())

        const traderBefore = await getBalances(await trader.getAddress())

        await router.connect(trader)['multicall(bytes[])']([...swapV3, ...swapV2, sweep])

        const traderAfter = await getBalances(await trader.getAddress())
        expect(traderAfter.token0).to.be.eq(traderBefore.token0 - 5n)
        expect(traderAfter.token1).to.be.eq(traderBefore.token1 + 2n)
      })
    })

    describe('merging', () => {
      // 0 ↘
      // 0 → 1 → 2

      it('exactIn x 2 + exactIn', async () => {
        const swapV3 = await exactInputV3(
          await Promise.all(tokens.slice(0, 2).map((token) => token.getAddress())),
          3,
          1,
          ADDRESS_THIS
        )
        const swapV2 = await exactInputV2(
          await Promise.all(tokens.slice(0, 2).map((token) => token.getAddress())),
          3,
          2,
          ADDRESS_THIS
        )

        const mergeSwap = await exactInputV3(
          await Promise.all(tokens.slice(1, 3).map((token) => token.getAddress())),
          CONTRACT_BALANCE,
          1,
          MSG_SENDER,
          true
        )

        const traderBefore = await getBalances(await trader.getAddress())

        await router.connect(trader)['multicall(bytes[])']([...swapV3, ...swapV2, ...mergeSwap])

        const traderAfter = await getBalances(await trader.getAddress())
        expect(traderAfter.token0).to.be.eq(traderBefore.token0 - 6n)
        expect(traderAfter.token2).to.be.eq(traderBefore.token2 + 1n)
      })

      it('exactOut x 2 + exactIn', async () => {
        const swapV3 = await exactOutputV3(
          await Promise.all(tokens.slice(0, 2).map((token) => token.getAddress())),
          1,
          3,
          ADDRESS_THIS
        )
        const swapV2 = await exactOutputV2(
          await Promise.all(tokens.slice(0, 2).map((token) => token.getAddress())),
          2,
          3,
          ADDRESS_THIS
        )

        const mergeSwap = await exactInputV3(
          await Promise.all(tokens.slice(1, 3).map((token) => token.getAddress())),
          CONTRACT_BALANCE,
          1,
          MSG_SENDER,
          true
        )

        const traderBefore = await getBalances(await trader.getAddress())

        await router.connect(trader)['multicall(bytes[])']([...swapV3, ...swapV2, ...mergeSwap])

        const traderAfter = await getBalances(await trader.getAddress())
        expect(traderAfter.token0).to.be.eq(traderBefore.token0 - 6n)
        expect(traderAfter.token2).to.be.eq(traderBefore.token2 + 1n)
      })
    })
  })
})
