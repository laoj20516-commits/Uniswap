/**
 * V3 SwapRouter02 gas tests: quotes via `Trade.fromRoute` on fork pool state.
 *
 * Included in the default Hardhat suite (full local UR gate — no pending skips).
 * Update snapshots when fork block / liquidity changes gas:
 *   UPDATE_SNAPSHOT=1 yarn workspace @laotl5342/universal-router test:hardhat:v3-fork-gas
 */
import type { Contract } from '@ethersproject/contracts'
import { SwapRouter, Trade } from '@laotl5342/router-sdk'
import { CurrencyAmount, Percent, TradeType } from '@laotl5342/sdk-core'
import snapshotGasCost from '@laotl5342/snapshot-gas-cost'
import { Route as V3RouteSDK } from '@laotl5342/v3-sdk'
import { SignerWithAddress } from '@nomiclabs/hardhat-ethers/signers'
import hre, { ethers } from 'hardhat'
import { TOKEN_ABI } from '../shared/abis'
import { ALICE_ADDRESS, MSG_SENDER } from '../shared/constants'
import '../shared/expect'
import { expandTo18DecimalsBN } from '../shared/helpers'
import {
  approveAndExecuteSwapRouter02,
  DAI,
  resetFork,
  seedMainnetTestBalances,
  WETH,
} from '../shared/mainnetForkHelpers'
import { expandTo18Decimals } from '../shared/swapRouter02Helpers'
import { makeV3PoolFromFork } from '../shared/v3ForkPoolHelpers'

describe('Uniswap V3 Gas (fork pool + fromRoute)', () => {
  let _alice: SignerWithAddress
  let bob: SignerWithAddress
  let _daiContract: Contract
  let _wethContract: Contract

  const amountIn = CurrencyAmount.fromRawAmount(DAI, expandTo18Decimals(5))
  const amountOut = CurrencyAmount.fromRawAmount(WETH, expandTo18Decimals(1))
  const slippageTolerance = new Percent(10, 100)

  beforeEach(async () => {
    await resetFork()
    await hre.network.provider.request({
      method: 'hardhat_impersonateAccount',
      params: [ALICE_ADDRESS],
    })
    _alice = await ethers.getSigner(ALICE_ADDRESS)
    bob = (await ethers.getSigners())[1]
    _daiContract = new ethers.Contract(DAI.address, TOKEN_ABI, bob)
    _wethContract = new ethers.Contract(WETH.address, TOKEN_ABI, bob)

    await seedMainnetTestBalances(bob, {
      dai: expandTo18DecimalsBN(100000),
      weth: expandTo18DecimalsBN(100),
    })
  })

  describe('SwapRouter02', () => {
    it('gas: fork pool exactIn one hop (fromRoute)', async () => {
      const pool = await makeV3PoolFromFork(bob, DAI, WETH)
      const trade = await Trade.fromRoute(new V3RouteSDK([pool], DAI, WETH), amountIn, TradeType.EXACT_INPUT)
      const { calldata } = SwapRouter.swapCallParameters(trade, {
        slippageTolerance,
        recipient: MSG_SENDER,
        deadlineOrPreviousBlockhash: 2000000000,
      })

      await snapshotGasCost(approveAndExecuteSwapRouter02({ value: '0', calldata }, DAI, WETH, bob))
    })

    it('gas: fork pool exactOut one hop (fromRoute)', async () => {
      const pool = await makeV3PoolFromFork(bob, DAI, WETH)
      const trade = await Trade.fromRoute(new V3RouteSDK([pool], DAI, WETH), amountOut, TradeType.EXACT_OUTPUT)
      const { calldata } = SwapRouter.swapCallParameters(trade, {
        slippageTolerance,
        recipient: MSG_SENDER,
        deadlineOrPreviousBlockhash: 2000000000,
      })

      await snapshotGasCost(approveAndExecuteSwapRouter02({ value: '0', calldata }, DAI, WETH, bob))
    })
  })
})
