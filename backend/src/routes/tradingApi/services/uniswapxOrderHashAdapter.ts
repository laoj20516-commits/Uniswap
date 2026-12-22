/**
 * UniswapX Order Hash Adapter
 *
 * Uses @laotl5342/uniswapx-sdk order classes for hashing so the backend
 * shares the same order hash logic as the SDK (single source of truth).
 */

import { ZeroAddress } from 'ethers'
import { UnsignedPriorityOrder, UnsignedV3DutchOrder } from '@laotl5342/uniswapx-sdk'
import type {
  UnsignedPriorityOrderInfoJSON,
  UnsignedV3DutchOrderInfoJSON,
} from '../../../services/quoteService.types.js'

const ZERO = ZeroAddress

/**
 * Build V3 order hash from internal orderInfoJSON using SDK UnsignedV3DutchOrder.hash()
 * (Permit2-witness / block-decay V3 model — aligned with @uniswap/uniswapx-sdk 3.0.0-beta.7).
 */
export function getV3OrderHashFromOrderInfo(
  orderInfo: UnsignedV3DutchOrderInfoJSON,
  chainId: number,
  inputToken: string,
): string {
  const o = orderInfo
  const order = UnsignedV3DutchOrder.fromJSON(
    {
      reactor: o.reactor ?? '',
      swapper: o.swapper ?? '',
      nonce: o.nonce ?? '0',
      deadline: o.deadline ?? 0,
      additionalValidationContract: o.additionalValidationContract ?? ZERO,
      additionalValidationData: o.additionalValidationData ?? '0x',
      cosigner: ZERO,
      startingBaseFee: o.startingBaseFee ?? '0',
      input: {
        token: inputToken,
        startAmount: o.input.startAmount,
        maxAmount: o.input.maxAmount,
        adjustmentPerGweiBaseFee: o.input.adjustmentPerGweiBaseFee,
        curve: o.input.curve,
      },
      outputs: o.outputs,
    },
    chainId,
  )
  return order.hash()
}

/**
 * Build Priority order hash from internal orderInfoJSON using SDK UnsignedPriorityOrder.hash()
 */
export function getPriorityOrderHashFromOrderInfo(
  orderInfo: UnsignedPriorityOrderInfoJSON,
  chainId: number,
): string {
  const o = orderInfo
  const order = UnsignedPriorityOrder.fromJSON(
    {
      reactor: o.reactor ?? '',
      swapper: o.swapper ?? '',
      nonce: o.nonce ?? '0',
      deadline: o.deadline ?? 0,
      additionalValidationContract: o.additionalValidationContract ?? ZERO,
      additionalValidationData: o.additionalValidationData ?? '0x',
      cosigner: ZERO,
      auctionStartBlock: o.auctionStartBlock ?? '0',
      baselinePriorityFeeWei: o.baselinePriorityFeeWei ?? '0',
      input: o.input,
      outputs: o.outputs,
    },
    chainId,
  )
  return order.hash()
}
