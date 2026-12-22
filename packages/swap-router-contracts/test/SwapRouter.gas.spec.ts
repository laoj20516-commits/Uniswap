import { loadFixture } from '@nomicfoundation/hardhat-network-helpers'
import { getAddress, MaxUint256, type ContractTransactionResponse } from 'ethers'
import { ethers } from 'hardhat'
import {
  IUniswapV3Pool,
  IWETH9,
  MockTimeSwapRouter02,
  TestERC20,
  TestUniswapV3Callee,
} from '../typechain-types'
import { asContractTriple, asDeployedContract } from './shared/asDeployedContract'
import completeFixture from './shared/completeFixture'
import { ADDRESS_THIS, FeeAmount, TICK_SPACINGS } from './shared/constants'
import { encodePriceSqrt } from './shared/encodePriceSqrt'
import { expandTo18Decimals } from './shared/expandTo18Decimals'
import { expect } from './shared/expect'
import { encodePath } from './shared/path'
import snapshotGasCost from './shared/snapshotGasCost'
import { getMaxTick, getMinTick } from './shared/ticks'

describe('SwapRouter gas tests', function () {
  this.timeout(40000)
  let wallet: Awaited<ReturnType<typeof ethers.getSigners>>[0]
  let trader: Awaited<ReturnType<typeof ethers.getSigners>>[0]

  async function swapRouterFixture() {
    const [w, t] = await ethers.getSigners()
    const { weth9, factory, router, tokens, nft } = await completeFixture()

    for (const token of tokens) {
      await token.approve(await router.getAddress(), MaxUint256)
      await token.approve(await nft.getAddress(), MaxUint256)
      await token.connect(t).approve(await router.getAddress(), MaxUint256)
      await token.transfer(await t.getAddress(), expandTo18Decimals(1_000_000))
    }

    const liquidity = 1000000
    async function createPool(tokenAddressA: string, tokenAddressB: string) {
      if (tokenAddressA.toLowerCase() > tokenAddressB.toLowerCase())
        [tokenAddressA, tokenAddressB] = [tokenAddressB, tokenAddressA]

      await nft.createAndInitializePoolIfNecessary(
        tokenAddressA,
        tokenAddressB,
        FeeAmount.MEDIUM,
        encodePriceSqrt(100005, 100000)
      )

      const liquidityParams = {
        token0: tokenAddressA,
        token1: tokenAddressB,
        fee: FeeAmount.MEDIUM,
        tickLower: getMinTick(TICK_SPACINGS[FeeAmount.MEDIUM]),
        tickUpper: getMaxTick(TICK_SPACINGS[FeeAmount.MEDIUM]),
        recipient: await w.getAddress(),
        amount0Desired: 1000000,
        amount1Desired: 1000000,
        amount0Min: 0,
        amount1Min: 0,
        deadline: 2 ** 32,
      }

      return nft.mint(liquidityParams)
    }

    async function createPoolWETH9(tokenAddress: string) {
      await weth9.deposit({ value: BigInt(liquidity * 2) })
      await weth9.approve(await nft.getAddress(), MaxUint256)
      return createPool(await weth9.getAddress(), tokenAddress)
    }

    await createPool(await tokens[0].getAddress(), await tokens[1].getAddress())
    await createPool(await tokens[1].getAddress(), await tokens[2].getAddress())
    await createPoolWETH9(await tokens[0].getAddress())

    const poolAddresses = await Promise.all([
      factory.getPool(await tokens[0].getAddress(), await tokens[1].getAddress(), FeeAmount.MEDIUM),
      factory.getPool(await tokens[1].getAddress(), await tokens[2].getAddress(), FeeAmount.MEDIUM),
      factory.getPool(await weth9.getAddress(), await tokens[0].getAddress(), FeeAmount.MEDIUM),
    ])

    const pools = asContractTriple<IUniswapV3Pool>(
      await Promise.all([
        ethers.getContractAt('IUniswapV3Pool', poolAddresses[0], w),
        ethers.getContractAt('IUniswapV3Pool', poolAddresses[1], w),
        ethers.getContractAt('IUniswapV3Pool', poolAddresses[2], w),
      ])
    )

    return {
      weth9,
      router,
      tokens,
      pools,
      wallet: w,
      trader: t,
    }
  }

  let weth9: IWETH9
  let router: MockTimeSwapRouter02
  let tokens: [TestERC20, TestERC20, TestERC20]
  let pools: [IUniswapV3Pool, IUniswapV3Pool, IUniswapV3Pool]

  before(async () => {
    ;[wallet, trader] = await ethers.getSigners()
  })

  beforeEach('load fixture', async () => {
    ;({ router, weth9, tokens, pools, wallet, trader } = await loadFixture(swapRouterFixture))
  })

  async function exactInput(
    path: string[],
    amountIn: number = 2,
    amountOutMinimum: number = 1
  ): Promise<ContractTransactionResponse> {
    const wethAddr = getAddress(await weth9.getAddress())
    const inputIsWETH = getAddress(path[0]) === wethAddr
    const outputIsWETH9 = getAddress(path[path.length - 1]) === wethAddr

    const value = inputIsWETH ? amountIn : 0

    const params = {
      path: encodePath(path, new Array(path.length - 1).fill(FeeAmount.MEDIUM)),
      recipient: outputIsWETH9 ? ADDRESS_THIS : await trader.getAddress(),
      deadline: 1,
      amountIn,
      amountOutMinimum: outputIsWETH9 ? 0 : amountOutMinimum, // save on calldata,
    }

    const data = [router.interface.encodeFunctionData('exactInput', [params])]
    if (outputIsWETH9) data.push(router.interface.encodeFunctionData('unwrapWETH9(uint256,address)', [amountOutMinimum, await trader.getAddress()]))

    // optimized for the gas test
    return data.length === 1
      ? router.connect(trader).exactInput(params, { value })
      : router.connect(trader)['multicall(bytes[])'](data, { value })
  }

  async function exactInputSingle(
    tokenIn: string,
    tokenOut: string,
    amountIn: number = 3,
    amountOutMinimum: number = 1,
    sqrtPriceLimitX96?: bigint
  ): Promise<ContractTransactionResponse> {
    const wethAddr = getAddress(await weth9.getAddress())
    const inputIsWETH = getAddress(tokenIn) === wethAddr
    const outputIsWETH9 = getAddress(tokenOut) === wethAddr

    const value = inputIsWETH ? amountIn : 0

    const params = {
      tokenIn,
      tokenOut,
      fee: FeeAmount.MEDIUM,
      sqrtPriceLimitX96: sqrtPriceLimitX96 ?? 0,
      recipient: outputIsWETH9 ? ADDRESS_THIS : await trader.getAddress(),
      deadline: 1,
      amountIn,
      amountOutMinimum: outputIsWETH9 ? 0 : amountOutMinimum, // save on calldata
    }

    const data = [router.interface.encodeFunctionData('exactInputSingle', [params])]
    if (outputIsWETH9) data.push(router.interface.encodeFunctionData('unwrapWETH9(uint256,address)', [amountOutMinimum, await trader.getAddress()]))

    // optimized for the gas test
    return data.length === 1
      ? router.connect(trader).exactInputSingle(params, { value })
      : router.connect(trader)['multicall(bytes[])'](data, { value })
  }

  async function exactOutput(path: string[]): Promise<ContractTransactionResponse> {
    const amountInMaximum = 10 // we don't care
    const amountOut = 1

    const wethAddr = getAddress(await weth9.getAddress())
    const inputIsWETH9 = getAddress(path[0]) === wethAddr
    const outputIsWETH9 = getAddress(path[path.length - 1]) === wethAddr

    const value = inputIsWETH9 ? amountInMaximum : 0

    const params = {
      path: encodePath(path.slice().reverse(), new Array(path.length - 1).fill(FeeAmount.MEDIUM)),
      recipient: outputIsWETH9 ? ADDRESS_THIS : await trader.getAddress(),
      deadline: 1,
      amountOut,
      amountInMaximum,
    }

    const data = [router.interface.encodeFunctionData('exactOutput', [params])]
    if (inputIsWETH9) data.push(router.interface.encodeFunctionData('refundETH'))
    if (outputIsWETH9) data.push(router.interface.encodeFunctionData('unwrapWETH9(uint256,address)', [amountOut, await trader.getAddress()]))

    return router.connect(trader)['multicall(bytes[])'](data, { value })
  }

  async function exactOutputSingle(
    tokenIn: string,
    tokenOut: string,
    amountOut: number = 1,
    amountInMaximum: number = 3,
    sqrtPriceLimitX96?: bigint
  ): Promise<ContractTransactionResponse> {
    const wethAddr = getAddress(await weth9.getAddress())
    const inputIsWETH9 = getAddress(tokenIn) === wethAddr
    const outputIsWETH9 = getAddress(tokenOut) === wethAddr

    const value = inputIsWETH9 ? amountInMaximum : 0

    const params = {
      tokenIn,
      tokenOut,
      fee: FeeAmount.MEDIUM,
      recipient: outputIsWETH9 ? ADDRESS_THIS : await trader.getAddress(),
      deadline: 1,
      amountOut,
      amountInMaximum,
      sqrtPriceLimitX96: sqrtPriceLimitX96 ?? 0,
    }

    const data = [router.interface.encodeFunctionData('exactOutputSingle', [params])]
    if (inputIsWETH9) data.push(router.interface.encodeFunctionData('unwrapWETH9(uint256,address)', [0, await trader.getAddress()]))
    if (outputIsWETH9) data.push(router.interface.encodeFunctionData('unwrapWETH9(uint256,address)', [amountOut, await trader.getAddress()]))

    return router.connect(trader)['multicall(bytes[])'](data, { value })
  }

  // TODO should really throw this in the fixture
  beforeEach('intialize feeGrowthGlobals', async () => {
    await exactInput([await tokens[0].getAddress(), await tokens[1].getAddress()], 1, 0)
    await exactInput([await tokens[1].getAddress(), await tokens[0].getAddress()], 1, 0)
    await exactInput([await tokens[1].getAddress(), await tokens[2].getAddress()], 1, 0)
    await exactInput([await tokens[2].getAddress(), await tokens[1].getAddress()], 1, 0)
    await exactInput([await tokens[0].getAddress(), await weth9.getAddress()], 1, 0)
    await exactInput([await weth9.getAddress(), await tokens[0].getAddress()], 1, 0)
  })

  beforeEach('ensure feeGrowthGlobals are >0', async () => {
    const slots = await Promise.all(
      pools.map((pool) =>
        Promise.all([
          pool.feeGrowthGlobal0X128().then((f) => f.toString()),
          pool.feeGrowthGlobal1X128().then((f) => f.toString()),
        ])
      )
    )

    expect(slots).to.deep.eq([
      ['340290874192793283295456993856614', '340290874192793283295456993856614'],
      ['340290874192793283295456993856614', '340290874192793283295456993856614'],
      ['340290874192793283295456993856614', '340290874192793283295456993856614'],
    ])
  })

  beforeEach('ensure ticks are 0 before', async () => {
    const slots = await Promise.all(pools.map((pool) => pool.slot0().then(({ tick }) => tick)))
    expect(slots).to.deep.eq([0, 0, 0])
  })

  afterEach('ensure ticks are 0 after', async () => {
    const slots = await Promise.all(pools.map((pool) => pool.slot0().then(({ tick }) => tick)))
    expect(slots).to.deep.eq([0, 0, 0])
  })

  describe('#exactInput', () => {
    it('0 -> 1', async () => {
      await snapshotGasCost(exactInput(await Promise.all(tokens.slice(0, 2).map((token) => token.getAddress()))))
    })

    it('0 -> 1 minimal', async () => {
      const calleeFactory = await ethers.getContractFactory('TestUniswapV3Callee')
      const callee = asDeployedContract<TestUniswapV3Callee>(await calleeFactory.deploy())

      await tokens[0].connect(trader).approve(await callee.getAddress(), MaxUint256)
      await snapshotGasCost(
        callee.connect(trader).swapExact0For1(await pools[0].getAddress(), 2, await trader.getAddress(), '4295128740')
      )
    })

    it('0 -> 1 -> 2', async () => {
      await snapshotGasCost(exactInput(await Promise.all(tokens.map((token) => token.getAddress())), 3))
    })

    it('WETH9 -> 0', async () => {
      const wA = await weth9.getAddress()
      const t0 = await tokens[0].getAddress()
      await snapshotGasCost(exactInput([wA, t0], wA.toLowerCase() < t0.toLowerCase() ? 2 : 3))
    })

    it('0 -> WETH9', async () => {
      const t0 = await tokens[0].getAddress()
      const wA = await weth9.getAddress()
      // amountIn must be large enough that post-swap router WETH balance satisfies unwrapWETH9(amountMinimum=1)
      await snapshotGasCost(exactInput([t0, wA], 3))
    })

    it('2 trades (via router)', async () => {
      await weth9.connect(trader).deposit({ value: 3 })
      await weth9.connect(trader).approve(await router.getAddress(), MaxUint256)
      const wA = await weth9.getAddress()
      const t0 = await tokens[0].getAddress()
      const t1 = await tokens[1].getAddress()
      const swap0 = {
        path: encodePath([wA, t0], [FeeAmount.MEDIUM]),
        recipient: ADDRESS_THIS,
        deadline: 1,
        amountIn: 3,
        amountOutMinimum: 0, // save on calldata
      }

      const swap1 = {
        path: encodePath([t1, t0], [FeeAmount.MEDIUM]),
        recipient: ADDRESS_THIS,
        deadline: 1,
        amountIn: 3,
        amountOutMinimum: 0, // save on calldata
      }

      const data = [
        router.interface.encodeFunctionData('exactInput', [swap0]),
        router.interface.encodeFunctionData('exactInput', [swap1]),
        router.interface.encodeFunctionData('sweepToken(address,uint256,address)', [t0, 2, await trader.getAddress()]),
      ]

      await snapshotGasCost(router.connect(trader)['multicall(bytes[])'](data))
    })

    it('3 trades (directly to sender)', async () => {
      await weth9.connect(trader).deposit({ value: 3 })
      await weth9.connect(trader).approve(await router.getAddress(), MaxUint256)
      const wA = await weth9.getAddress()
      const t0 = await tokens[0].getAddress()
      const t1 = await tokens[1].getAddress()
      const t2 = await tokens[2].getAddress()
      const traderAddr = await trader.getAddress()
      const swap0 = {
        path: encodePath([wA, t0], [FeeAmount.MEDIUM]),
        recipient: traderAddr,
        deadline: 1,
        amountIn: 3,
        amountOutMinimum: 1,
      }

      const swap1 = {
        path: encodePath([t0, t1], [FeeAmount.MEDIUM]),
        recipient: traderAddr,
        deadline: 1,
        amountIn: 3,
        amountOutMinimum: 1,
      }

      const swap2 = {
        path: encodePath([t1, t2], [FeeAmount.MEDIUM]),
        recipient: traderAddr,
        deadline: 1,
        amountIn: 3,
        amountOutMinimum: 1,
      }

      const data = [
        router.interface.encodeFunctionData('exactInput', [swap0]),
        router.interface.encodeFunctionData('exactInput', [swap1]),
        router.interface.encodeFunctionData('exactInput', [swap2]),
      ]

      await snapshotGasCost(router.connect(trader)['multicall(bytes[])'](data))
    })
  })

  it('3 trades (directly to sender)', async () => {
    await weth9.connect(trader).deposit({ value: 3 })
    await weth9.connect(trader).approve(await router.getAddress(), MaxUint256)
    const wA = await weth9.getAddress()
    const t0 = await tokens[0].getAddress()
    const t1 = await tokens[1].getAddress()
    const traderAddr = await trader.getAddress()
    const swap0 = {
      path: encodePath([wA, t0], [FeeAmount.MEDIUM]),
      recipient: traderAddr,
      deadline: 1,
      amountIn: 3,
      amountOutMinimum: 1,
    }

    const swap1 = {
      path: encodePath([t1, t0], [FeeAmount.MEDIUM]),
      recipient: traderAddr,
      deadline: 1,
      amountIn: 3,
      amountOutMinimum: 1,
    }

    const data = [
      router.interface.encodeFunctionData('exactInput', [swap0]),
      router.interface.encodeFunctionData('exactInput', [swap1]),
    ]

    await snapshotGasCost(router.connect(trader)['multicall(bytes[])'](data))
  })

  describe('#exactInputSingle', () => {
    it('0 -> 1', async () => {
      await snapshotGasCost(exactInputSingle(await tokens[0].getAddress(), await tokens[1].getAddress()))
    })

    it('WETH9 -> 0', async () => {
      const wA = await weth9.getAddress()
      const t0 = await tokens[0].getAddress()
      await snapshotGasCost(exactInputSingle(wA, t0, wA.toLowerCase() < t0.toLowerCase() ? 2 : 3))
    })

    it('0 -> WETH9', async () => {
      const t0 = await tokens[0].getAddress()
      const wA = await weth9.getAddress()
      await snapshotGasCost(exactInputSingle(t0, wA, 3))
    })
  })

  describe('#exactOutput', () => {
    it('0 -> 1', async () => {
      await snapshotGasCost(exactOutput(await Promise.all(tokens.slice(0, 2).map((token) => token.getAddress()))))
    })

    it('0 -> 1 -> 2', async () => {
      await snapshotGasCost(exactOutput(await Promise.all(tokens.map((token) => token.getAddress()))))
    })

    it('WETH9 -> 0', async () => {
      await snapshotGasCost(exactOutput([await weth9.getAddress(), await tokens[0].getAddress()]))
    })

    it('0 -> WETH9', async () => {
      await snapshotGasCost(exactOutput([await tokens[0].getAddress(), await weth9.getAddress()]))
    })
  })

  describe('#exactOutputSingle', () => {
    it('0 -> 1', async () => {
      await snapshotGasCost(exactOutputSingle(await tokens[0].getAddress(), await tokens[1].getAddress()))
    })

    it('WETH9 -> 0', async () => {
      await snapshotGasCost(exactOutputSingle(await weth9.getAddress(), await tokens[0].getAddress()))
    })

    it('0 -> WETH9', async () => {
      await snapshotGasCost(exactOutputSingle(await tokens[0].getAddress(), await weth9.getAddress()))
    })
  })
})
