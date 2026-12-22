import type { LogDescription } from '@ethersproject/abi'
import { TransactionReceipt } from '@ethersproject/abstract-provider'
import type { Contract } from '@ethersproject/contracts'
import { SignerWithAddress } from '@nomiclabs/hardhat-ethers/signers'
import { BigNumber, BigNumberish } from 'ethers'
import { ethers } from 'hardhat'
import { UniversalRouter } from '../../typechain'
import { DEADLINE } from './constants'
import { parseEvents, V2_EVENTS, V3_EVENTS } from './parseEvents'
import { RoutePlanner } from './planner'

type V2SwapEventArgs = {
  amount0In: BigNumber
  amount0Out: BigNumber
  amount1In: BigNumber
  amount1Out: BigNumber
}

type V3SwapEventArgs = {
  amount0: BigNumber
  amount1: BigNumber
}

type ExecutionParams = {
  wethBalanceBefore: BigNumber
  wethBalanceAfter: BigNumber
  daiBalanceBefore: BigNumber
  daiBalanceAfter: BigNumber
  usdcBalanceBefore: BigNumber
  usdcBalanceAfter: BigNumber
  ethBalanceBefore: BigNumber
  ethBalanceAfter: BigNumber
  v2SwapEventArgs: V2SwapEventArgs | undefined
  v3SwapEventArgs: V3SwapEventArgs | undefined
  receipt: TransactionReceipt
  gasSpent: BigNumber
}

function toV2SwapEventArgs(event: LogDescription | undefined): V2SwapEventArgs | undefined {
  if (!event) {
    return undefined
  }
  const { amount0In, amount0Out, amount1In, amount1Out } = event.args
  return {
    amount0In: BigNumber.from(amount0In),
    amount0Out: BigNumber.from(amount0Out),
    amount1In: BigNumber.from(amount1In),
    amount1Out: BigNumber.from(amount1Out),
  }
}

function toV3SwapEventArgs(event: LogDescription | undefined): V3SwapEventArgs | undefined {
  if (!event) {
    return undefined
  }
  const { amount0, amount1 } = event.args
  return {
    amount0: BigNumber.from(amount0),
    amount1: BigNumber.from(amount1),
  }
}

export async function executeRouter(
  planner: RoutePlanner,
  caller: SignerWithAddress,
  router: UniversalRouter,
  wethContract: Contract,
  daiContract: Contract,
  usdcContract: Contract,
  value?: BigNumberish
): Promise<ExecutionParams> {
  const ethBalanceBefore: BigNumber = await ethers.provider.getBalance(caller.address)
  const wethBalanceBefore: BigNumber = await wethContract.balanceOf(caller.address)
  const daiBalanceBefore: BigNumber = await daiContract.balanceOf(caller.address)
  const usdcBalanceBefore: BigNumber = await usdcContract.balanceOf(caller.address)

  const { commands, inputs } = planner

  // FLAG_ALLOW_REVERT sub-plans make eth_estimateGas treat OOG inners as success (63/64 rule).
  const receipt = await (
    await router.connect(caller)['execute(bytes,bytes[],uint256)'](commands, inputs, DEADLINE, {
      value,
      gasLimit: 12_000_000,
    })
  ).wait()
  const gasSpent = receipt.gasUsed.mul(receipt.effectiveGasPrice)
  const v2SwapEventArgs = toV2SwapEventArgs(parseEvents(V2_EVENTS, receipt)[0])
  const v3SwapEventArgs = toV3SwapEventArgs(parseEvents(V3_EVENTS, receipt)[0])

  const ethBalanceAfter: BigNumber = await ethers.provider.getBalance(caller.address)
  const wethBalanceAfter: BigNumber = await wethContract.balanceOf(caller.address)
  const daiBalanceAfter: BigNumber = await daiContract.balanceOf(caller.address)
  const usdcBalanceAfter: BigNumber = await usdcContract.balanceOf(caller.address)

  return {
    wethBalanceBefore,
    wethBalanceAfter,
    daiBalanceBefore,
    daiBalanceAfter,
    usdcBalanceBefore,
    usdcBalanceAfter,
    ethBalanceBefore,
    ethBalanceAfter,
    v2SwapEventArgs,
    v3SwapEventArgs,
    receipt,
    gasSpent,
  }
}
