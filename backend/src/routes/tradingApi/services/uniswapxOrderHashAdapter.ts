/**
 * UniswapX Order Hash Adapter
 *
 * Uses @laotl5342/uniswapx-sdk order classes for hashing so the backend
 * shares the same order hash logic as the SDK (single source of truth).
 */

import { BigNumber } from '@ethersproject/bignumber'
import {
  UnsignedV3DutchOrder,
  UnsignedPriorityOrder,
} from '@laotl5342/uniswapx-sdk'
import type {
  UnsignedV3DutchOrderInfoJSON,
  UnsignedPriorityOrderInfoJSON,
} from '../../../services/quoteService.types.js'

/**
 * Build V3 order hash from backend orderInfoJSON using SDK's UnsignedV3DutchOrder.hash()
 * Uses the same decoded fields (exclusiveFiller, permit2Signature) as buildV3OrderInfoJSON.
 * @param inputToken - Input token address (V3 orderInfoJSON.input does not include token)
 */
export function getV3OrderHashFromOrderInfo(
  orderInfo: UnsignedV3DutchOrderInfoJSON,
  chainId: number,
  inputToken: string
): string {
  const o = orderInfo
  const firstOutput = o.outputs?.[0]
  if (!firstOutput) {
    throw new Error('V3 order must have at least one output')
  }
  const order = new UnsignedV3DutchOrder(
    {
      reactor: o.reactor ?? '',
      swapper: o.swapper ?? '',
      nonce: BigNumber.from(o.nonce ?? '0'),
      deadline: o.deadline ?? 0,
      input: {
        token: inputToken,
        startAmount: BigNumber.from(o.input?.startAmount ?? '0'),
        endAmount: BigNumber.from(o.input?.maxAmount ?? '0'),
      },
      outputs: [
        {
          token: firstOutput.token,
          startAmount: BigNumber.from(firstOutput.startAmount ?? '0'),
          endAmount: BigNumber.from(firstOutput.minAmount ?? '0'),
          recipient: firstOutput.recipient ?? '',
        },
      ],
      exclusiveFiller: o.exclusiveFiller ?? '0x0000000000000000000000000000000000000000',
      exclusivityOverrideBps: parseInt(String(o.exclusivityOverrideBps ?? '0'), 10),
      permit2Signature: o.permit2Signature ?? '0x',
      additionalValidationContract: o.additionalValidationContract ?? '0x0000000000000000000000000000000000000000',
      additionalValidationData: o.additionalValidationData ?? '0x',
    },
    chainId
  )
  return order.hash()
}

/**
 * Build Priority order hash from backend orderInfoJSON using SDK's UnsignedPriorityOrder.hash()
 */
export function getPriorityOrderHashFromOrderInfo(
  orderInfo: UnsignedPriorityOrderInfoJSON,
  chainId: number
): string {
  const o = orderInfo
  const firstOutput = o.outputs?.[0]
  if (!firstOutput) {
    throw new Error('Priority order must have at least one output')
  }
  const order = new UnsignedPriorityOrder(
    {
      reactor: o.reactor ?? '',
      swapper: o.swapper ?? '',
      nonce: BigNumber.from(o.nonce ?? '0'),
      deadline: o.deadline ?? 0,
      input: {
        token: o.input?.token ?? '',
        startAmount: BigNumber.from(o.input?.amount ?? '0'),
        endAmount: BigNumber.from(o.input?.amount ?? '0'),
      },
      outputs: [
        {
          token: firstOutput.token,
          startAmount: BigNumber.from(firstOutput.amount ?? '0'),
          endAmount: BigNumber.from(firstOutput.amount ?? '0'),
          recipient: firstOutput.recipient ?? '',
        },
      ],
      exclusiveFiller: o.exclusiveFiller ?? '0x0000000000000000000000000000000000000000',
      exclusivityOverrideBps: parseInt(String(o.exclusivityOverrideBps ?? '0'), 10),
      permit2Signature: o.permit2Signature ?? '0x',
      additionalValidationContract: o.additionalValidationContract ?? '0x0000000000000000000000000000000000000000',
      additionalValidationData: o.additionalValidationData ?? '0x',
      mpsPerPriorityFeeWei: parseInt(String(o.mpsPerPriorityFeeWei ?? '0'), 10),
      baselinePriorityFeeWei: parseInt(String(o.baselinePriorityFeeWei ?? '0'), 10),
    },
    chainId
  )
  return order.hash()
}
