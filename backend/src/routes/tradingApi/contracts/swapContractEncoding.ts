/**
 * Trading API swap calldata — single import surface for local contract packages.
 *
 * - Universal Router execute + WETH9 wrap/unwrap + revert decode:
 *   @laotl5342/universal-router/contractEncoding
 * - SwapRouter02 encode/decode + deployments:
 *   @laotl5342/swap-router-contracts/contractEncoding
 * - UniswapX Reactor ABIs: @laotl5342/uniswapx-sdk typechain factories
 */
import { defaultAbiCoder } from '@ethersproject/abi'

export {
  encodeUniversalRouterExecute,
  encodeWeth9Deposit,
  encodeWeth9Withdraw,
  parseUniversalRouterRevertError,
  UNIVERSAL_ROUTER_EXECUTE_ABI,
  UNIVERSAL_ROUTER_CONTRACT_ABI,
  UNIVERSAL_ROUTER_INTERFACE,
} from '@laotl5342/universal-router/contractEncoding'

export {
  decodeSwapRouter02Revert,
  encodeSwapRouter02Function,
  ISwapRouter02_ABI,
  ISwapRouter02_INTERFACE,
  parseSwapRouter02Calldata,
  resolveSwapRouter02Address,
  SWAP_ROUTER02_CONTRACT_ABI,
  SWAP_ROUTER02_INTERFACE,
  SWAP_ROUTER02_MAINNET_FALLBACK,
} from '@laotl5342/swap-router-contracts/contractEncoding'

export type { ParsedSwapRouter02Call } from '@laotl5342/swap-router-contracts/contractEncoding'

import { parseUniversalRouterRevertError } from '@laotl5342/universal-router/contractEncoding'
import { decodeSwapRouter02Revert } from '@laotl5342/swap-router-contracts/contractEncoding'

export type DecodedSwapRevert = {
  kind: string
  selector?: string
  errorName?: string
  decodedArgs?: string[]
}

/** Decode swap simulation revert — Universal Router custom errors, then SwapRouter02, then Error(string)/Panic. */
export function decodeSwapCalldataRevert(revertData: string | undefined): DecodedSwapRevert | null {
  if (!revertData || !revertData.startsWith('0x') || revertData.length < 10) {
    return null
  }

  const selector = revertData.slice(0, 10)

  try {
    const parsed = parseUniversalRouterRevertError(revertData)
    return {
      kind: 'universal-router-custom-error',
      selector,
      errorName: parsed.name,
      decodedArgs: parsed.args.map((a: unknown) =>
        typeof a === 'string' ? a : (a as { toString?: () => string })?.toString?.() ?? String(a),
      ),
    }
  } catch {
    // fallthrough
  }

  const sr02 = decodeSwapRouter02Revert(revertData)
  if (sr02) {
    return {
      kind: 'swap-router02-custom-error',
      selector,
      errorName: sr02.name,
      decodedArgs: sr02.args.map((a: unknown) =>
        typeof a === 'string' ? a : (a as { toString?: () => string })?.toString?.() ?? String(a),
      ),
    }
  }

  try {
    if (selector === '0x08c379a0') {
      const [msg] = defaultAbiCoder.decode(['string'], '0x' + revertData.slice(10))
      return { kind: 'Error(string)', selector, errorName: 'Error(string)', decodedArgs: [String(msg)] }
    }
    if (selector === '0x4e487b71') {
      const [code] = defaultAbiCoder.decode(['uint256'], '0x' + revertData.slice(10))
      return { kind: 'Panic(uint256)', selector, errorName: 'Panic(uint256)', decodedArgs: [String(code)] }
    }
  } catch {
    // ignore
  }

  return { kind: 'unknown', selector }
}

import {
  ExclusiveDutchOrderReactor__factory,
  V2DutchOrderReactor__factory,
  V3DutchOrderReactor__factory,
  PriorityOrderReactor__factory,
} from '@laotl5342/uniswapx-sdk'

export {
  ExclusiveDutchOrderReactor__factory,
  V2DutchOrderReactor__factory,
  V3DutchOrderReactor__factory,
  PriorityOrderReactor__factory,
}

/** Reactor.execute(SignedOrder) — shared across Exclusive / V2 / V3 reactors (UniswapX). */
export const REACTOR_EXECUTE_INTERFACE = ExclusiveDutchOrderReactor__factory.createInterface()
